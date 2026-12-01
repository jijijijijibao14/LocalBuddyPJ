const router = require("express").Router();
const rateLimit = require("express-rate-limit");
const c = require("../controllers/authController");
const { protect } = require("../middleware/auth");
const passwordResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau." },
});
const passwordResetSubmitLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Bạn đã thử quá nhiều lần. Vui lòng thử lại sau." },
});
router.post("/register", c.register);
router.post("/register/verify-otp", c.verifyRegistrationOtp);
router.post("/login", c.login);
router.post("/google", c.googleLogin);
router.post("/forgot-password", passwordResetLimiter, c.forgotPassword);
router.post("/reset-password", passwordResetSubmitLimiter, c.resetPassword);
router.get("/me", protect, c.me);
module.exports = router;
