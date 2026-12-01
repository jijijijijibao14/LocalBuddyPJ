const mongoose = require("mongoose");

const kycVerificationSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    provider: {
      type: String,
      enum: ["idswyft"],
      default: "idswyft",
      immutable: true,
    },
    providerVerificationId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    providerUserId: {
      type: String,
      required: true,
      select: false,
    },
    status: {
      type: String,
      enum: ["pending", "verified", "rejected", "manual_review", "abandoned", "error"],
      default: "pending",
      index: true,
    },
    providerStatus: { type: String, default: "AWAITING_FRONT" },
    verificationMode: { type: String, default: "full" },
    sandbox: { type: Boolean, default: false },
    failureReason: { type: String, default: "" },
    checkedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

kycVerificationSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model("KycVerification", kycVerificationSchema);
