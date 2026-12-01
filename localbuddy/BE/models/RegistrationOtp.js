const mongoose = require("mongoose");

const registrationOtpSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    fullName: { type: String, required: true, trim: true, maxlength: 100 },
    passwordHash: { type: String, required: true, select: false },
    phone: { type: String, default: "" },
    role: { type: String, enum: ["traveler", "local"], required: true },
    otpHash: { type: String, required: true, select: false },
    otpExpiresAt: { type: Date, required: true },
    attempts: { type: Number, default: 0 },
    sendCount: { type: Number, default: 1 },
    windowStartedAt: { type: Date, required: true },
    nextResendAt: { type: Date, required: true },
    cleanupAt: { type: Date, required: true },
    deliveryPending: { type: Boolean, default: true },
  },
  { timestamps: true },
);

registrationOtpSchema.index({ cleanupAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("RegistrationOtp", registrationOtpSchema);
