const crypto = require("crypto");
const User = require("../models/User");
const KycVerification = require("../models/KycVerification");
const BuddyProfile = require("../models/BuddyProfile");
const idswyftService = require("../services/idswyftService");
const {
  isManualReviewResult,
  toLocalKycStatus,
  toUserKycStatus,
} = require("../utils/kycStatus");

function publicVerification(verification) {
  if (!verification) return null;
  return {
    id: verification._id,
    provider: verification.provider,
    status: verification.status,
    providerStatus: verification.providerStatus,
    verificationMode: verification.verificationMode,
    sandbox: verification.sandbox,
    failureReason: verification.failureReason || "",
    createdAt: verification.createdAt,
    checkedAt: verification.checkedAt,
    completedAt: verification.completedAt,
  };
}

exports.initialize = async (req, res) => {
  try {
    if (!["local", "traveler"].includes(req.user.role)) {
      return res.status(403).json({
        message: "Chỉ tài khoản Local và Traveler mới được xác minh danh tính.",
      });
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ message: "Không tìm thấy tài khoản." });
    }

    if (user.kycStatus === "Verified") {
      const realProviderVerification = await KycVerification.exists({
        user: user._id,
        status: "verified",
        ...((process.env.NODE_ENV === "production" || process.env.RENDER === "true") ? { sandbox: false } : {}),
      });
      if (realProviderVerification) {
        return res.status(409).json({
          message: "Tài khoản đã được xác minh danh tính.",
          kycStatus: user.kycStatus,
        });
      }

      // Invalidate any legacy demo-only Verified flag before starting a real attempt.
      user.kycStatus = "Not Started";
      await user.save();
      if (user.role === "local") {
        await BuddyProfile.updateOne(
          { user: user._id },
          { $set: { verified: false } },
        );
      }
    }

    // Keep the provider's user identifier stable and UUID-compliant.
    const providerUserId = crypto.randomUUID();
    const initialized = await idswyftService.initializeVerification({ providerUserId });

    // A new attempt supersedes any unfinished attempt for this user.
    await KycVerification.updateMany(
      { user: user._id, status: "pending" },
      { $set: { status: "abandoned" } },
    );

    const verification = await KycVerification.create({
      user: user._id,
      providerVerificationId: initialized.verificationId,
      providerUserId,
      status: "pending",
      providerStatus: initialized.providerStatus,
      verificationMode: initialized.verificationMode,
      sandbox: initialized.sandbox,
    });

    user.kycStatus = "Pending";
    await user.save();

    // Session token is only returned for the immediate redirect and is never
    // persisted in MongoDB or included in application logs.
    return res.status(201).json({
      success: true,
      verificationUrl: initialized.verificationUrl,
      kycStatus: user.kycStatus,
      verification: publicVerification(verification),
    });
  } catch (error) {
    if (error.code === "IDSWYFT_NOT_CONFIGURED") {
      return res.status(503).json({ message: error.message });
    }
    if (
      error.code === "IDSWYFT_INVALID_URL" ||
      error.code === "IDSWYFT_HTTPS_REQUIRED" ||
      error.code === "IDSWYFT_SANDBOX_IN_PRODUCTION" ||
      error.code === "IDSWYFT_INVALID_MODE"
    ) {
      console.error("[KYC] Invalid Idswyft configuration:", error.code);
      return res.status(503).json({
        message: "Cấu hình dịch vụ xác minh danh tính chưa hợp lệ.",
      });
    }

    console.error("[KYC] Could not initialize verification:", {
      code: error.code || "UNKNOWN",
      status: error.status || null,
    });
    return res.status(502).json({
      message: "Không thể khởi tạo phiên xác minh với Idswyft. Vui lòng thử lại.",
    });
  }
};

exports.getStatus = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ message: "Không tìm thấy tài khoản." });
    }

    const latest = await KycVerification.findOne({ user: user._id })
      .sort({ createdAt: -1 });

    if (
      latest &&
      latest.sandbox &&
      (process.env.NODE_ENV === "production" || process.env.RENDER === "true")
    ) {
      // Sandbox sessions are test-only and must not be carried into a
      // production deployment, even if both environments share MongoDB.
      latest.status = "abandoned";
      latest.failureReason = "Sandbox result is not valid in production";
      await latest.save();
      user.kycStatus = "Not Started";
      await user.save();
      if (user.role === "local") {
        await BuddyProfile.updateOne(
          { user: user._id },
          { $set: { verified: false } },
        );
      }
    }

    if (!latest) {
      // Before this integration, LocalBuddy exposed a demo endpoint that could
      // set kycStatus=Verified without a real provider result. Such legacy
      // statuses are not valid proof of identity.
      if (user.kycStatus === "Verified") {
        user.kycStatus = "Not Started";
        await user.save();
        if (user.role === "local") {
          await BuddyProfile.updateOne(
            { user: user._id },
            { $set: { verified: false } },
          );
        }
      }

      return res.json({
        kycStatus: user.kycStatus || "Not Started",
        role: user.role,
        verification: null,
        history: [],
      });
    }

    const shouldResolveManualReview =
      latest.status === "manual_review" &&
      latest.failureReason === "Additional review required";
    const shouldRefreshPending =
      latest.status === "pending" &&
      (!latest.checkedAt || Date.now() - latest.checkedAt.getTime() >= 10_000);
    const shouldRefreshProvider = shouldResolveManualReview || shouldRefreshPending;

    if (shouldRefreshProvider) {
      try {
        const providerResult = await idswyftService.getVerificationStatus(
          latest.providerVerificationId,
        );
        const nextStatus = toLocalKycStatus(providerResult);

        latest.providerStatus = String(providerResult.status || latest.providerStatus);
        latest.checkedAt = new Date();

        if (nextStatus !== "pending") {
          latest.status = nextStatus;
          latest.failureReason =
            nextStatus === "rejected"
              ? isManualReviewResult(providerResult)
                ? "VERIFICATION_RETRY_AVAILABLE"
                : "Verification failed"
              : nextStatus === "manual_review"
                ? "Additional review required"
                : "";
          latest.completedAt = new Date();
          user.kycStatus = toUserKycStatus(nextStatus);
          await user.save();
        }
        await latest.save();
      } catch (providerError) {
        // A temporary provider/network issue must not erase the last known KYC
        // state or prevent the user from using unrelated LocalBuddy features.
        console.error("[KYC] Status refresh failed:", {
          code: providerError.code || "UNKNOWN",
          status: providerError.status || null,
        });
      }
    }

    if (latest.status !== "pending") {
      const mappedUserStatus = toUserKycStatus(latest.status);
      if (user.kycStatus !== mappedUserStatus) {
        user.kycStatus = mappedUserStatus;
        await user.save();
      }
    }

    return res.json({
      kycStatus: user.kycStatus || toUserKycStatus(latest.status),
      role: user.role,
      verification: publicVerification(latest),
      history: [],
    });
  } catch (error) {
    console.error("[KYC] Could not load status:", error.message);
    return res.status(500).json({
      message: "Không thể tải trạng thái xác minh danh tính.",
    });
  }
};
