const test = require("node:test");
const assert = require("node:assert/strict");
const { isManualReviewResult, toLocalKycStatus } = require("./kycStatus");

test("manual review maps to retryable rejection without marking the identity verified", () => {
  const providerResult = {
    final_result: "manual_review",
  };

  assert.equal(isManualReviewResult(providerResult), true);
  assert.equal(toLocalKycStatus(providerResult), "rejected");
});

test("only an explicit provider verified result maps to Verified", () => {
  assert.equal(toLocalKycStatus({ final_result: "verified" }), "verified");
  assert.equal(toLocalKycStatus({ status: "COMPLETE" }), "pending");
});
