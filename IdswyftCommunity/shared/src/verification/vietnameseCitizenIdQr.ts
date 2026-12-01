export interface VietnameseCitizenIdQrPayload {
  [field: string]: unknown;
  full_name: string;
  id_number: string;
  date_of_birth: string;
}

const VIETNAMESE_GENDER_VALUES = new Set(['NAM', 'NỮ', 'MALE', 'FEMALE', 'M', 'F']);

function parseDateOfBirth(value: string): string | null {
  const match = value.match(/^(\d{2})[/-]?(\d{2})[/-]?(\d{4})$/);
  if (!match) return null;

  const [, day, month, year] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (
    date.getUTCFullYear() !== Number(year)
    || date.getUTCMonth() !== Number(month) - 1
    || date.getUTCDate() !== Number(day)
    || Number(year) < 1900
  ) {
    return null;
  }

  return `${year}-${month}-${day}`;
}

/**
 * Parse the pipe-delimited data used by Vietnamese citizen-ID QR codes.
 * The raw QR value is intentionally not returned or logged.
 */
export function parseVietnameseCitizenIdQr(rawValue: string): VietnameseCitizenIdQrPayload | null {
  const fields = rawValue.replace(/^\uFEFF/, '').replace(/\r/g, '').split('|').map(field => field.trim());
  if (fields.length < 5) return null;

  const idNumber = fields[0];
  const fullName = fields[2].replace(/\s+/g, ' ');
  const dateOfBirth = parseDateOfBirth(fields[3]);
  const gender = fields[4].toLocaleUpperCase('vi-VN');

  if (!/^\d{12}$/.test(idNumber)) return null;
  if (fullName.length < 2 || !/\p{L}/u.test(fullName)) return null;
  if (!VIETNAMESE_GENDER_VALUES.has(gender)) return null;
  if (!dateOfBirth) return null;

  return {
    full_name: fullName,
    id_number: idNumber,
    date_of_birth: dateOfBirth,
  };
}
