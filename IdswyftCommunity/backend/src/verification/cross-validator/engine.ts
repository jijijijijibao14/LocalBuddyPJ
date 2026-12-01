/**
 * Cross-Validator Engine
 *
 * Pure, synchronous, stateless. No I/O. No side effects.
 * Takes front + back extraction results and produces a CrossValidationResult
 * with per-field breakdown and overall weighted score.
 */

import type { FrontExtractionResult, BackExtractionResult, CrossValidationResult } from '@idswyft/shared';
import { FIELD_WEIGHTS, THRESHOLD_PASS, THRESHOLD_REVIEW } from './config.js';
import { compareIdNumber, compareName, compareDate, compareNationality, compareAddress } from './comparators.js';
import { normalizeDate } from './normalizers.js';
import { validateDlNumber } from './dlNumberValidator.js';
import type { DlValidationResult } from './dlNumberValidator.js';

/** Map field names to their comparator functions */
const COMPARATORS: Record<string, (front: string, back: string) => number> = {
  id_number: compareIdNumber,
  full_name: compareName,
  date_of_birth: compareDate,
  expiry_date: compareDate,
  nationality: compareNationality,
};

/**
 * Extract a field value from OCR data, trying multiple possible key names.
 */
function extractFrontField(ocr: Record<string, unknown>, field: string): string {
  if (field === 'full_name') {
    // Try full_name, then construct from first + last
    const full = ocr.full_name || ocr.name;
    if (full) return String(full);
    const first = ocr.first_name || ocr.firstName || ocr.given_name;
    const last = ocr.last_name || ocr.lastName || ocr.family_name || ocr.surname;
    return [first, last].filter(Boolean).map(String).join(' ');
  }
  const value = ocr[field];
  return value != null ? String(value) : '';
}

/**
 * Extract a field value from barcode/QR payload, trying multiple possible key names.
 */
function extractBackField(payload: Record<string, unknown>, field: string): string {
  if (field === 'full_name') {
    // Try full_name, then construct from first + last
    const full = payload.full_name || payload.name;
    if (full) return String(full);
    const first = payload.first_name || payload.firstName;
    const last = payload.last_name || payload.lastName;
    return [first, last].filter(Boolean).map(String).join(' ');
  }
  const value = payload[field];
  return value != null ? String(value) : '';
}

/**
 * Describe a field value for debug logging without exposing raw PII.
 * Never return the raw value — only presence/length so logs stay audit-safe.
 */
function describeFieldForLog(field: string, value: string): string {
  const trimmed = value?.trim() ?? '';
  return trimmed ? `present=true, length=${trimmed.length}` : 'present=false, length=0';
}

/**
 * Check if a document expiry date is in the past.
 */
function isExpired(frontExpiry: string, backExpiry: string): boolean {
  // Try to parse from either source
  const normalized = normalizeDate(frontExpiry) || normalizeDate(backExpiry);
  if (!normalized) return false; // Can't determine, don't flag

  const expiry = new Date(normalized);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return expiry < today;
}

/**
 * Cross-validate front and back extraction results.
 * Returns a CrossValidationResult with per-field scores, overall weighted score, and verdict.
 */
export function crossValidate(
  front: FrontExtractionResult,
  back: BackExtractionResult,
): CrossValidationResult {
  const frontOcr = front.ocr as Record<string, unknown>;
  const backQrPayload = (back.qr_payload || {}) as Record<string, unknown>;
  const frontQrPayload = (front.qr_payload || {}) as Record<string, unknown>;
  const hasComparableData = (payload: Record<string, unknown>): boolean =>
    Object.keys(FIELD_WEIGHTS).some(field => extractBackField(payload, field).trim().length > 0);
  // A validated Vietnamese citizen-ID QR may be printed on the front (older cards).
  // Prefer it to partial OCR from the reverse, which is not an authoritative barcode.
  const backPayload = hasComparableData(frontQrPayload)
    ? frontQrPayload
    : backQrPayload;

  // If barcode returned all-empty fields, we can't cross-validate.
  // Flag for REVIEW so a human inspects — unreadable barcode should NOT auto-pass.
  // The session still proceeds to live capture (REVIEW unlocks it), but the
  // verification will be flagged for manual review before final approval.
  const backHasData = hasComparableData(backPayload);
  if (!backHasData) {
    const emptyFieldScores: Record<string, { score: number; passed: boolean; weight: number }> = {};
    for (const [field, config] of Object.entries(FIELD_WEIGHTS)) {
      emptyFieldScores[field] = { score: 0, passed: false, weight: config.weight };
    }

    // Check document expiry from front OCR only
    const frontExpiry = extractFrontField(frontOcr, 'expiry_date');
    const documentExpired = frontExpiry ? isExpired(frontExpiry, '') : false;

    console.log('🔎 ── Cross-Validation: back data empty — REVIEW (barcode unreadable) ──');

    return {
      overall_score: 0.80,  // Between REVIEW (0.75) and PASS (0.92) — flags for manual review
      field_scores: emptyFieldScores,
      has_critical_failure: false,
      document_expired: documentExpired,
      verdict: documentExpired ? 'REJECT' : 'REVIEW',
    };
  }

  const fieldScores: Record<string, { score: number; passed: boolean; weight: number }> = {};
  let hasCriticalFailure = false;
  let hasMissingCriticalField = false;
  let matchedWeight = 0;   // sum of weights for fields present on both sides
  let weightedScore = 0;   // sum of (score * weight) for matched fields

  console.log('🔎 ── Cross-Validation Start ──────────────────────');

  for (const [field, config] of Object.entries(FIELD_WEIGHTS)) {
    const frontValue = extractFrontField(frontOcr, field);
    const backValue = extractBackField(backPayload, field);

    
const frontPresent = frontValue.trim().length > 0;
const backPresent = backValue.trim().length > 0;
const bothPresent = frontPresent && backPresent;

// Missing data is not proof of mismatch.
// Keep it for manual review instead of rejecting the document.
if (!bothPresent) {
  fieldScores[field] = {
    score: 0,
    passed: false,
    weight: config.weight,
  };

  if (config.critical) {
    hasMissingCriticalField = true;
    console.log(
      `REVIEW ${field}: missing on ${!frontPresent ? 'front' : 'back'}`
    );
  } else {
    console.log(`SKIPPED ${field}: non-critical field missing`);
  }

  continue;
}

// Both sides contain data: compare normally.
const comparator = COMPARATORS[field];
const isVietnameseDocument = ['VN', 'VNM', 'VIETNAM'].includes(
  String(frontOcr.issuing_country || '').toUpperCase(),
);
const score = field === 'date_of_birth' && isVietnameseDocument
  ? compareDate(frontValue, backValue, 'DMY')
  : comparator ? comparator(frontValue, backValue) : 0;
const passed = score >= config.passThreshold;

fieldScores[field] = {
  score,
  passed,
  weight: config.weight,
};

matchedWeight += config.weight;
weightedScore += score * config.weight;

if (config.critical && !passed) {
  hasCriticalFailure = true;
}

const fieldStatus = passed
  ? 'PASS'
  : (config.critical ? 'REJECT' : 'REVIEW');

console.log(
  `${fieldStatus} ${field} (w=${config.weight}, critical=${config.critical}): score=${score.toFixed(3)}`
);
console.log(
  `front: ${describeFieldForLog(field, frontValue)} | back: ${describeFieldForLog(field, backValue)}`
);


    const status = passed ? '✅' : (config.critical ? '❌ CRITICAL' : '⚠️');
    console.log(`${status} ${field} (w=${config.weight}, critical=${config.critical}): score=${score.toFixed(3)}, passed=${passed}`);
    console.log(`     front: ${describeFieldForLog(field, frontValue)} | back: ${describeFieldForLog(field, backValue)}`);
  }

  // ── DL Number Format Validation (weight 0 — supplementary signal) ──
  const frontIdNumber = extractFrontField(frontOcr, 'id_number');
  const issuingCountry = (frontOcr.issuing_country as string) || null;
  // Try to detect issuing state from address or other OCR fields
  const issuingState = (frontOcr.issuing_state as string) || null;
  const dlValidation: DlValidationResult = validateDlNumber(frontIdNumber, issuingCountry, issuingState);

  if (dlValidation.verdict !== 'SKIP') {
    const dlIcon = dlValidation.verdict === 'PASS' ? '✅' : dlValidation.verdict === 'FAIL' ? '⚠️' : '🔍';
    console.log(`${dlIcon} dl_format_validation (w=0, supplementary): verdict=${dlValidation.verdict}`);
    console.log(`     id_number: present=${!!frontIdNumber}, length=${frontIdNumber?.length ?? 0} | detail: ${dlValidation.detail}`);
  }

  // ── Address Validation (weight 0 — supplementary signal) ──
  const frontAddress = extractFrontField(frontOcr, 'address');
  const backAddress = extractBackField(backPayload, 'address');
  let addressValidation: CrossValidationResult['address_validation'] = undefined;

  if (frontAddress.trim() && backAddress.trim()) {
    const addrScore = compareAddress(frontAddress, backAddress);
    const addrVerdict = addrScore >= 0.70 ? 'PASS' as const
      : addrScore >= 0.40 ? 'REVIEW' as const
      : 'FAIL' as const;
    addressValidation = {
      score: Math.round(addrScore * 100) / 100,
      verdict: addrVerdict,
      front_address: frontAddress,
      back_address: backAddress,
    };
    const addrIcon = addrVerdict === 'PASS' ? '✅' : addrVerdict === 'REVIEW' ? '🔍' : '⚠️';
    console.log(`${addrIcon} address_validation (w=0, supplementary): score=${addrScore.toFixed(3)}, verdict=${addrVerdict}`);
    console.log(`     front: ${describeFieldForLog('address', frontAddress)} | back: ${describeFieldForLog('address', backAddress)}`);
  }

  // Normalize score: only count fields that were actually compared
  const overallScore = matchedWeight > 0
    ? Math.round((weightedScore / matchedWeight) * 100) / 100
    : 0;

  // Check document expiry
  const frontExpiry = extractFrontField(frontOcr, 'expiry_date');
  const backExpiry = extractBackField(backPayload, 'expiry_date');
  const documentExpired = isExpired(frontExpiry, backExpiry);

  // Determine verdict
  let verdict: 'PASS' | 'REVIEW' | 'REJECT';
  if (documentExpired || hasCriticalFailure) {
  verdict = 'REJECT';
  } else if (hasMissingCriticalField) {
    verdict = 'REVIEW';
  } else if (overallScore >= THRESHOLD_PASS) {
    verdict = 'PASS';
  } else if (overallScore >= THRESHOLD_REVIEW) {
    verdict = 'REVIEW';
  } else {
    verdict = 'REJECT';
  }

  // DL format nudge: if format validation FAILED and we're borderline PASS, nudge to REVIEW
  if (dlValidation.verdict === 'FAIL' && verdict === 'PASS' && overallScore < THRESHOLD_PASS + 0.05) {
    verdict = 'REVIEW';
    console.log('⚠️  DL format validation FAIL nudged verdict from PASS → REVIEW');
  }

  console.log('🔎 ── Cross-Validation Result ─────────────────────');
  console.log(`   Matched weight: ${matchedWeight.toFixed(2)} / 1.00 (${Object.keys(fieldScores).filter(f => fieldScores[f].score > 0 || FIELD_WEIGHTS[f]?.critical).length} fields compared)`);
  console.log(`   Overall score: ${overallScore} (PASS >= ${THRESHOLD_PASS}, REVIEW >= ${THRESHOLD_REVIEW})`);
  console.log(`   Critical failure: ${hasCriticalFailure}, Document expired: ${documentExpired}`);
  console.log(`   Verdict: ${verdict}`);
  console.log('🔎 ────────────────────────────────────────────────');

  return {
    overall_score: overallScore,
    field_scores: fieldScores,
    has_critical_failure: hasCriticalFailure,
    document_expired: documentExpired,
    verdict,
    dl_format_validation: dlValidation.verdict !== 'SKIP' ? dlValidation : undefined,
    address_validation: addressValidation,
  };
}
