const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const { OAuth2Client } = require("google-auth-library");
const User = require("../models/User");
const RegistrationOtp = require("../models/RegistrationOtp");
const { notifyRole } = require("../utils/notifications");
const registrationEmail = require("../utils/registrationEmail");

const OTP_LIFETIME_MS = 2 * 60 * 1000;
const OTP_RESEND_DELAY_MS = 30 * 1000;
const OTP_WINDOW_MS = 15 * 60 * 1000;
const OTP_DELIVERY_LOCK_MS = 60 * 1000;
const OTP_MAX_SENDS = 3;
const OTP_MAX_ATTEMPTS = 5;
const PASSWORD_RESET_OTP_TTL_MS = 10 * 60 * 1000;
const PASSWORD_RESET_COOLDOWN_MS = 60 * 1000;
const PASSWORD_RESET_OTP_MAX_ATTEMPTS = 5;

const googleClient = new OAuth2Client();

function makeToken(user) {
  return jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, {
    expiresIn: "7d",
  });
}
function safeUser(user) {
  return {
    _id: user._id,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    role: user.role,
    status: user.status,
    kycStatus: user.kycStatus,
    walletBalance: user.walletBalance,
    bio: user.bio || "",
    city: user.city || "",
    languages: user.languages || [],
    interests: user.interests || [],
    avatar: user.avatar || "",
    profileComplete: Boolean(user.profileComplete),
    createdAt: user.createdAt,
  };
}
exports.register = async (req, res) => {
  try {
    const {
      fullName,
      email,
      password,
      phone = "",
      role = "traveler",
    } = req.body;
    if (!fullName?.trim() || !email || !password)
      return res
        .status(400)
        .json({ message: "Vui lòng nhập họ tên, email và mật khẩu." });
    if (!["traveler", "local"].includes(role))
      return res.status(400).json({
        message:
          "Vai trò đăng ký không hợp lệ. Chỉ được chọn Traveler hoặc Local.",
      });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      return res.status(400).json({ message: "Email không hợp lệ." });
    if (password.length < 8)
      return res
        .status(400)
        .json({ message: "Mật khẩu cần có ít nhất 8 ký tự." });
    if (phone && !/^0\d{9}$/.test(phone))
      return res.status(400).json({
        message: "Số điện thoại cần gồm 10 chữ số và bắt đầu bằng 0.",
      });
    const normalizedEmail = email.trim().toLowerCase();
    if (await User.findOne({ email: normalizedEmail }))
      return res.status(409).json({ message: "Email đã được sử dụng." });

    const now = new Date();
    const currentOtp = await RegistrationOtp.findOne({ email: normalizedEmail });
    const withinWindow =
      currentOtp && currentOtp.cleanupAt > now;
    const deliveryLockActive =
      currentOtp?.deliveryPending &&
      (!currentOtp.updatedAt ||
        now.getTime() - currentOtp.updatedAt.getTime() < OTP_DELIVERY_LOCK_MS);
    if (withinWindow && deliveryLockActive)
      return res.status(429).json({ message: "Email đang được gửi mã xác minh. Vui lòng chờ." });
    if (withinWindow && currentOtp.attempts >= OTP_MAX_ATTEMPTS)
      return res.status(429).json({
        message: "Bạn đã nhập sai quá số lần cho phép. Vui lòng thử lại sau 15 phút.",
      });
    if (withinWindow && currentOtp.sendCount >= OTP_MAX_SENDS)
      return res.status(429).json({
        message: "Bạn đã gửi tối đa 3 mã. Vui lòng thử lại sau 15 phút.",
      });
    if (withinWindow && currentOtp.nextResendAt > now)
      return res.status(429).json({
        message: "Vui lòng đợi trước khi gửi lại mã.",
        retryAfterSeconds: Math.ceil((currentOtp.nextResendAt - now) / 1000),
      });

    const windowStartedAt = withinWindow ? currentOtp.windowStartedAt : now;
    const sendCount = withinWindow ? currentOtp.sendCount + 1 : 1;
    const code = crypto.randomInt(100000, 1000000).toString();
    const [otpHash, passwordHash] = await Promise.all([
      bcrypt.hash(code, 10),
      bcrypt.hash(password, 12),
    ]);

    await RegistrationOtp.findOneAndUpdate(
      { email: normalizedEmail },
      {
        $set: {
          fullName: fullName.trim(),
          passwordHash,
          phone,
          role,
          otpHash,
          otpExpiresAt: new Date(0),
          attempts: withinWindow ? currentOtp.attempts : 0,
          sendCount,
          windowStartedAt,
          nextResendAt: new Date(now.getTime() + OTP_RESEND_DELAY_MS),
          cleanupAt: new Date(windowStartedAt.getTime() + OTP_WINDOW_MS),
          deliveryPending: true,
        },
      },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
    );

    try {
      await registrationEmail.sendRegistrationOtp(normalizedEmail, fullName.trim(), code);
    } catch (error) {
      await RegistrationOtp.deleteOne({ email: normalizedEmail, otpHash });
      console.error("Registration OTP email delivery failed:", error.message);
      const emailError = String(error?.message || "");
      return res.status(503).json({
        message:
          emailError.startsWith("Gmail ") ||
          emailError.startsWith("Không kết nối được Gmail")
            ? emailError
            : "Không gửi được email xác minh. Kiểm tra cấu hình Gmail rồi thử lại.",
      });
    }

    const activated = await RegistrationOtp.updateOne(
      { email: normalizedEmail, otpHash, deliveryPending: true },
      {
        $set: {
          otpExpiresAt: new Date(Date.now() + OTP_LIFETIME_MS),
          deliveryPending: false,
        },
      },
    );
    if (activated.modifiedCount !== 1) {
      await RegistrationOtp.deleteOne({ email: normalizedEmail, otpHash });
      return res.status(503).json({
        message: "Không thể kích hoạt mã xác minh. Vui lòng yêu cầu mã mới.",
      });
    }

    return res.status(200).json({
      message: "Mã xác minh đã được gửi đến email của bạn.",
      expiresInSeconds: OTP_LIFETIME_MS / 1000,
      resendAvailableInSeconds: OTP_RESEND_DELAY_MS / 1000,
    });
  } catch (e) {
    return res.status(500).json({
      message: "Không thể tạo tài khoản.",
      detail: process.env.NODE_ENV === "development" ? e.message : undefined,
    });
  }
};

exports.verifyRegistrationOtp = async (req, res) => {
  try {
    const email = req.body.email?.trim().toLowerCase();
    const code = req.body.otp?.trim();
    if (!email || !/^\d{6}$/.test(code || "")) {
      return res.status(400).json({ message: "Vui lòng nhập email và mã OTP gồm 6 chữ số." });
    }

    const pending = await RegistrationOtp.findOne({ email }).select(
      "+otpHash +passwordHash",
    );
    if (!pending)
      return res.status(400).json({ message: "Mã xác minh không hợp lệ hoặc đã hết hạn." });
    if (pending.deliveryPending)
      return res.status(503).json({ message: "Email xác minh chưa được gửi thành công." });
    if (pending.attempts >= OTP_MAX_ATTEMPTS)
      return res.status(429).json({ message: "Bạn đã nhập sai quá số lần cho phép. Hãy yêu cầu mã mới." });
    if (pending.otpExpiresAt <= new Date())
      return res.status(410).json({ message: "Mã xác minh đã hết hạn. Vui lòng gửi lại mã." });

    if (!(await bcrypt.compare(code, pending.otpHash))) {
      const attempt = await RegistrationOtp.updateOne(
        {
          _id: pending._id,
          attempts: { $lt: OTP_MAX_ATTEMPTS },
          otpExpiresAt: { $gt: new Date() },
          deliveryPending: false,
        },
        { $inc: { attempts: 1 } },
      );
      if (attempt.modifiedCount !== 1)
        return res.status(429).json({ message: "Bạn đã nhập sai quá số lần cho phép. Hãy yêu cầu mã mới." });
      const attemptsLeft = OTP_MAX_ATTEMPTS - pending.attempts - 1;
      return res.status(400).json({
        message:
          attemptsLeft > 0
            ? `Mã xác minh không chính xác. Bạn còn ${attemptsLeft} lần thử.`
            : "Mã xác minh không chính xác. Hãy yêu cầu mã mới.",
      });
    }

    if (await User.findOne({ email }))
      return res.status(409).json({ message: "Email đã được sử dụng." });

    const consumed = await RegistrationOtp.findOneAndDelete({
      _id: pending._id,
      otpHash: pending.otpHash,
      otpExpiresAt: { $gt: new Date() },
      attempts: { $lt: OTP_MAX_ATTEMPTS },
      deliveryPending: false,
    }).select("+passwordHash");
    if (!consumed)
      return res.status(400).json({ message: "Mã xác minh không hợp lệ hoặc đã hết hạn." });

    try {
      const user = await User.create({
        fullName: consumed.fullName,
        email,
        password: consumed.passwordHash,
        phone: consumed.phone,
        role: consumed.role,
        status: "Active",
      });
      return res.status(201).json({
        message: "Đăng ký thành công. Bạn có thể đăng nhập.",
        user: safeUser(user),
      });
    } catch (error) {
      if (error.code === 11000)
        return res.status(409).json({ message: "Email đã được sử dụng." });
      throw error;
    }
  } catch (e) {
    return res.status(500).json({
      message: "Không thể xác minh mã đăng ký.",
      detail: process.env.NODE_ENV === "development" ? e.message : undefined,
    });
  }
};

exports.forgotPassword = async (req, res) => {
  const genericMessage =
    "Nếu email có tài khoản, mã OTP đặt lại mật khẩu sẽ được gửi đến hộp thư.";
  try {
    const email = req.body.email?.trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      return res.status(400).json({ message: "Vui lòng nhập email hợp lệ." });

    const user = await User.findOne({ email }).select("+passwordResetRequestedAt");
    if (!user) return res.json({ message: genericMessage });

    const now = new Date();
    if (
      user.passwordResetRequestedAt &&
      now.getTime() - user.passwordResetRequestedAt.getTime() <
        PASSWORD_RESET_COOLDOWN_MS
    ) {
      return res.json({ message: genericMessage });
    }

    const code = crypto.randomInt(100000, 1000000).toString();
    const otpHash = await bcrypt.hash(code, 10);
    const updatedUser = await User.findOneAndUpdate(
      {
        _id: user._id,
        $or: [
          { passwordResetRequestedAt: { $exists: false } },
          {
            passwordResetRequestedAt: {
              $lte: new Date(now.getTime() - PASSWORD_RESET_COOLDOWN_MS),
            },
          },
        ],
      },
      {
        $set: {
          passwordResetOtpHash: otpHash,
          passwordResetOtpExpires: new Date(now.getTime() + PASSWORD_RESET_OTP_TTL_MS),
          passwordResetOtpAttempts: 0,
          passwordResetRequestedAt: now,
        },
      },
      { new: true },
    ).select("fullName email");
    if (!updatedUser) return res.json({ message: genericMessage });

    try {
      await registrationEmail.sendPasswordResetOtp(
        updatedUser.email,
        updatedUser.fullName,
        code,
      );
    } catch (error) {
      await User.updateOne(
        { _id: updatedUser._id, passwordResetOtpHash: otpHash },
        {
          $unset: {
            passwordResetOtpHash: 1,
            passwordResetOtpExpires: 1,
            passwordResetOtpAttempts: 1,
          },
        },
      );
      console.error("Password reset email delivery failed:", error.message);
    }

    return res.json({ message: genericMessage });
  } catch (error) {
    console.error("Password reset request failed:", error.message);
    return res.status(500).json({
      message: "Không thể xử lý yêu cầu đặt lại mật khẩu. Vui lòng thử lại.",
    });
  }
};

exports.resetPassword = async (req, res) => {
  try {
    const email = req.body.email?.trim().toLowerCase();
    const otp = req.body.otp?.trim();
    const { password } = req.body;
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      return res.status(400).json({ message: "Vui lòng nhập email hợp lệ." });
    if (!/^\d{6}$/.test(otp || ""))
      return res.status(400).json({ message: "Mã OTP cần gồm 6 chữ số." });
    if (typeof password !== "string" || password.length < 8)
      return res.status(400).json({ message: "Mật khẩu cần có ít nhất 8 ký tự." });

    const user = await User.findOne({ email }).select(
      "+passwordResetOtpHash +passwordResetOtpExpires +passwordResetOtpAttempts",
    );
    if (
      !user ||
      !user.passwordResetOtpHash ||
      !user.passwordResetOtpExpires ||
      user.passwordResetOtpExpires <= new Date()
    )
      return res.status(400).json({ message: "Mã OTP không hợp lệ hoặc đã hết hạn. Hãy yêu cầu mã mới." });
    if ((user.passwordResetOtpAttempts || 0) >= PASSWORD_RESET_OTP_MAX_ATTEMPTS)
      return res.status(429).json({ message: "Bạn đã nhập sai quá số lần cho phép. Hãy yêu cầu mã mới." });

    if (!(await bcrypt.compare(otp, user.passwordResetOtpHash))) {
      const attempt = await User.updateOne(
        {
          _id: user._id,
          passwordResetOtpHash: user.passwordResetOtpHash,
          passwordResetOtpExpires: { $gt: new Date() },
          passwordResetOtpAttempts: { $lt: PASSWORD_RESET_OTP_MAX_ATTEMPTS },
        },
        { $inc: { passwordResetOtpAttempts: 1 } },
      );
      if (attempt.modifiedCount !== 1)
        return res.status(429).json({ message: "Mã OTP không hợp lệ hoặc đã hết hạn. Hãy yêu cầu mã mới." });
      if ((user.passwordResetOtpAttempts || 0) + 1 >= PASSWORD_RESET_OTP_MAX_ATTEMPTS)
        return res.status(429).json({ message: "Bạn đã nhập sai quá số lần cho phép. Hãy yêu cầu mã mới." });
      return res.status(400).json({ message: "Mã OTP không chính xác." });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const updatedUser = await User.findOneAndUpdate(
      {
        _id: user._id,
        passwordResetOtpHash: user.passwordResetOtpHash,
        passwordResetOtpExpires: { $gt: new Date() },
        passwordResetOtpAttempts: { $lt: PASSWORD_RESET_OTP_MAX_ATTEMPTS },
      },
      {
        $set: { password: passwordHash },
        $unset: {
          passwordResetOtpHash: 1,
          passwordResetOtpExpires: 1,
          passwordResetOtpAttempts: 1,
          passwordResetRequestedAt: 1,
        },
      },
      { new: true, runValidators: true },
    );
    if (!updatedUser)
      return res.status(400).json({ message: "Mã OTP không hợp lệ hoặc đã hết hạn. Hãy yêu cầu mã mới." });

    return res.json({ message: "Đổi mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới." });
  } catch (error) {
    return res.status(500).json({ message: "Không thể đổi mật khẩu. Vui lòng thử lại." });
  }
};

exports.googleLogin = async (req, res) => {
  const { GOOGLE_CLIENT_ID } = process.env;
  if (!GOOGLE_CLIENT_ID)
    return res.status(503).json({
      message: "Đăng nhập Google chưa được cấu hình trên máy chủ (thiếu GOOGLE_CLIENT_ID).",
    });

  const idToken = req.body.idToken;
  if (typeof idToken !== "string" || !idToken.trim())
    return res.status(400).json({ message: "Thiếu Google ID token." });

  let googleUser;
  try {
    const ticket = await googleClient.verifyIdToken({
      idToken,
      audience: GOOGLE_CLIENT_ID,
    });
    const payload = ticket.getPayload();
    if (
      !payload ||
      payload.email_verified !== true ||
      !payload.email ||
      !payload.sub
    ) {
      return res.status(401).json({ message: "Tài khoản Google chưa được xác minh." });
    }
    googleUser = {
      email: payload.email.trim().toLowerCase(),
      fullName: payload.name?.trim() || payload.email,
      avatar: payload.picture || "",
    };
  } catch (error) {
    console.error("Google ID token verification failed:", error.message);
    return res.status(401).json({ message: "Google ID token không hợp lệ hoặc đã hết hạn." });
  }

  try {
    let user = await User.findOne({ email: googleUser.email }).select("+password");
    if (!user) {
      const unusablePassword = await bcrypt.hash(crypto.randomBytes(32).toString("hex"), 12);
      try {
        user = await User.create({
          ...googleUser,
          password: unusablePassword,
          role: "traveler",
          status: "Active",
        });
      } catch (error) {
        if (error.code !== 11000) throw error;
        user = await User.findOne({ email: googleUser.email }).select("+password");
      }
    }

    if (!user || user.status !== "Active")
      return res.status(403).json({
        message: user
          ? `Tài khoản đang ở trạng thái: ${user.status}.`
          : "Không thể đăng nhập bằng tài khoản Google này.",
      });

    const firstLogin = !user.lastLoginAt;
    user.lastLoginAt = new Date();
    if (typeof user.save === "function") await user.save();
    if (firstLogin && ["local", "traveler"].includes(user.role)) {
      await notifyRole("admin", {
        title: "Người dùng mới đăng nhập",
        message: `${user.fullName} (${user.email}) đăng nhập lần đầu với vai trò ${user.role === "local" ? "Local" : "Traveler"}.`,
        link: "/admin",
        type: "first_login",
      });
    }

    return res.json({ token: makeToken(user), user: safeUser(user) });
  } catch (error) {
    console.error("Google login failed:", error.message);
    return res.status(500).json({ message: "Đăng nhập Google thất bại." });
  }
};

exports.login = async (req, res) => {
  try {
    const email = req.body.email?.trim().toLowerCase();
    const { password } = req.body;
    if (!email || !password)
      return res
        .status(400)
        .json({ message: "Vui lòng nhập email và mật khẩu." });
    const user = await User.findOne({ email }).select("+password");
    if (!user || !(await bcrypt.compare(password, user.password)))
      return res
        .status(401)
        .json({ message: "Email hoặc mật khẩu không chính xác." });
    if (user.status !== "Active")
      return res
        .status(403)
        .json({ message: `Tài khoản đang ở trạng thái: ${user.status}.` });
    const firstLogin = !user.lastLoginAt;
    user.lastLoginAt = new Date();
    if (typeof user.save === "function") await user.save();
    if (firstLogin && ["local", "traveler"].includes(user.role)) {
      await notifyRole("admin", {
        title: "Người dùng mới đăng nhập",
        message: `${user.fullName} (${user.email}) đăng nhập lần đầu với vai trò ${user.role === "local" ? "Local" : "Traveler"}.`,
        link: "/admin",
        type: "first_login",
      });
    }
    res.json({ token: makeToken(user), user: safeUser(user) });
  } catch (e) {
    res.status(500).json({ message: "Đăng nhập thất bại." });
  }
};
exports.me = async (req, res) => res.json(safeUser(req.user));
