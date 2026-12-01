function toLocalKycStatus(providerResult) {
  const finalResult = String(providerResult?.final_result || "").toLowerCase();

  if (finalResult === "verified") return "verified";
  if (finalResult === "failed" || finalResult === "manual_review") return "rejected";
  return "pending";
}

function isManualReviewResult(providerResult) {
  return String(providerResult?.final_result || "").toLowerCase() === "manual_review";
}

function toUserKycStatus(status) {
  return {
    verified: "Verified",
    rejected: "Rejected",
    manual_review: "Manual Review",
    pending: "Pending",
    abandoned: "Not Started",
    error: "Not Started",
  }[status] || "Pending";
}

module.exports = {
  isManualReviewResult,
  toLocalKycStatus,
  toUserKycStatus,
};
