const test = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { OAuth2Client } = require("google-auth-library");
const User = require("../models/User");
const RegistrationOtp = require("../models/RegistrationOtp");
const registrationEmail = require("../utils/registrationEmail");
const {
  forgotPassword,
  googleLogin,
  login,
  register,
  resetPassword,
  verifyRegistrationOtp,
} = require("./authController");

function response() {
  return {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

function googleTicket(payload) {
  return { getPayload: () => payload };
}

test("Google login verifies the ID token and creates a default Traveler account", async (t) => {
  const previousClientId = process.env.GOOGLE_CLIENT_ID;
  process.env.GOOGLE_CLIENT_ID = "test-client-id";
  t.after(() => {
    if (previousClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = previousClientId;
  });

  const verify = t.mock.method(
    OAuth2Client.prototype,
    "verifyIdToken",
    async ({ idToken, audience }) => {
      assert.equal(idToken, "verified-token");
      assert.equal(audience, "test-client-id");
      return googleTicket({
        sub: "google-account",
        email: "traveler@example.test",
        email_verified: true,
        name: "Traveler",
        picture: "https://example.test/avatar.png",
      });
    },
  );
  t.mock.method(User, "findOne", () => ({ select: async () => null }));
  const createdUser = {
    _id: "user-1",
    fullName: "Traveler",
    email: "traveler@example.test",
    role: "traveler",
    status: "Active",
    lastLoginAt: new Date(),
    save: async () => {},
  };
  const create = t.mock.method(User, "create", async (data) => {
    assert.equal(data.role, "traveler");
    assert.equal(data.email, "traveler@example.test");
    assert.notEqual(data.password, "verified-token");
    return createdUser;
  });
  t.mock.method(jwt, "sign", () => "app-jwt");

  const res = response();
  await googleLogin({ body: { idToken: "verified-token" } }, res);

  assert.equal(verify.mock.callCount(), 1);
  assert.equal(create.mock.callCount(), 1);
  assert.equal(res.body.token, "app-jwt");
  assert.equal(res.body.user.role, "traveler");
});

test("Google login rejects unverified Google email", async (t) => {
  const previousClientId = process.env.GOOGLE_CLIENT_ID;
  process.env.GOOGLE_CLIENT_ID = "test-client-id";
  t.after(() => {
    if (previousClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = previousClientId;
  });

  t.mock.method(OAuth2Client.prototype, "verifyIdToken", async () =>
    googleTicket({
      sub: "google-account",
      email: "unverified@example.test",
      email_verified: false,
    }),
  );
  const findUser = t.mock.method(User, "findOne", () => {
    throw new Error("Unverified email must not be used to find an account.");
  });
  const res = response();
  await googleLogin({ body: { idToken: "token" } }, res);

  assert.equal(res.statusCode, 401);
  assert.equal(findUser.mock.callCount(), 0);
});

test("Google login exposes missing server configuration", async (t) => {
  const previousClientId = process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_ID;
  t.after(() => {
    if (previousClientId !== undefined) process.env.GOOGLE_CLIENT_ID = previousClientId;
  });
  const verify = t.mock.method(OAuth2Client.prototype, "verifyIdToken", async () => {
    throw new Error("Token verification must not run.");
  });
  const res = response();
  await googleLogin({ body: { idToken: "token" } }, res);

  assert.equal(res.statusCode, 503);
  assert.match(res.body.message, /GOOGLE_CLIENT_ID/);
  assert.equal(verify.mock.callCount(), 0);
});

test("registration email failure leaves no usable OTP", async (t) => {
  t.mock.method(User, "findOne", async () => null);
  t.mock.method(RegistrationOtp, "findOne", async () => null);
  t.mock.method(RegistrationOtp, "findOneAndUpdate", async () => ({}));
  const removeOtp = t.mock.method(RegistrationOtp, "deleteOne", async () => ({}));
  t.mock.method(registrationEmail, "sendRegistrationOtp", async () => {
    throw new Error("SMTP delivery failed");
  });
  t.mock.method(console, "error", () => {});

  const res = response();
  await register(
    {
      body: {
        fullName: "Traveler",
        email: "traveler@example.test",
        password: "password123",
        role: "traveler",
      },
    },
    res,
  );

  assert.equal(res.statusCode, 503);
  assert.equal(removeOtp.mock.callCount(), 1);
  assert.equal(removeOtp.mock.calls[0].arguments[0].email, "traveler@example.test");
  assert.ok(removeOtp.mock.calls[0].arguments[0].otpHash);
});

test("registration retries after a stale OTP delivery lock", async (t) => {
  const now = Date.now();
  t.mock.method(User, "findOne", async () => null);
  t.mock.method(RegistrationOtp, "findOne", async () => ({
    cleanupAt: new Date(now + 10 * 60 * 1000),
    deliveryPending: true,
    updatedAt: new Date(now - 2 * 60 * 1000),
    sendCount: 1,
    attempts: 0,
    windowStartedAt: new Date(now - 2 * 60 * 1000),
    nextResendAt: new Date(now - 90 * 1000),
  }));
  const saveOtp = t.mock.method(RegistrationOtp, "findOneAndUpdate", async () => ({}));
  t.mock.method(RegistrationOtp, "updateOne", async () => ({ modifiedCount: 1 }));
  t.mock.method(registrationEmail, "sendRegistrationOtp", async () => {});

  const res = response();
  await register(
    {
      body: {
        fullName: "Traveler",
        email: "traveler@example.test",
        password: "password123",
        role: "traveler",
      },
    },
    res,
  );

  assert.equal(res.statusCode, 200);
  assert.equal(saveOtp.mock.callCount(), 1);
  assert.equal(saveOtp.mock.calls[0].arguments[1].$set.sendCount, 2);
});

test("registration creates an account only after consuming a valid OTP", async (t) => {
  const passwordHash = await bcrypt.hash("password123", 4);
  const otpHash = await bcrypt.hash("246810", 4);
  const pending = {
    _id: "otp-1",
    email: "traveler@example.test",
    fullName: "Traveler",
    passwordHash,
    phone: "0912345678",
    role: "traveler",
    otpHash,
    otpExpiresAt: new Date(Date.now() + 60_000),
    attempts: 0,
    deliveryPending: false,
  };
  t.mock.method(RegistrationOtp, "findOne", () => ({
    select: async () => pending,
  }));
  t.mock.method(RegistrationOtp, "findOneAndDelete", () => ({
    select: async () => pending,
  }));
  t.mock.method(User, "findOne", async () => null);
  const create = t.mock.method(User, "create", async (data) => ({
    ...data,
    _id: "user-1",
    status: "Active",
    createdAt: new Date(),
  }));

  const res = response();
  await verifyRegistrationOtp(
    { body: { email: "TRAVELER@example.test", otp: "246810" } },
    res,
  );

  assert.equal(res.statusCode, 201);
  assert.equal(create.mock.callCount(), 1);
  assert.equal(create.mock.calls[0].arguments[0].password, passwordHash);
  assert.notEqual(res.body.user.password, passwordHash);
});

test("forgot password emails a one-time OTP while storing only its hash", async (t) => {
  const user = {
    _id: "user-1",
    email: "traveler@example.test",
    fullName: "Traveler",
    passwordResetRequestedAt: null,
  };
  t.mock.method(User, "findOne", () => ({ select: async () => user }));
  let sentCode;
  const update = t.mock.method(User, "findOneAndUpdate", (filter, changes) => {
    assert.equal(filter._id, "user-1");
    assert.equal(changes.$set.passwordResetOtpHash.length, 60);
    assert.ok(changes.$set.passwordResetOtpExpires instanceof Date);
    assert.equal(changes.$set.passwordResetOtpAttempts, 0);
    return {
      select: async () => user,
    };
  });
  t.mock.method(registrationEmail, "sendPasswordResetOtp", async (_email, _name, code) => {
    sentCode = code;
  });

  const res = response();
  await forgotPassword({ body: { email: "TRAVELER@example.test" } }, res);

  assert.equal(res.statusCode, 200);
  assert.match(sentCode, /^\d{6}$/);
  assert.equal(
    await bcrypt.compare(
      sentCode,
      update.mock.calls[0].arguments[1].$set.passwordResetOtpHash,
    ),
    true,
  );
  assert.notEqual(
    update.mock.calls[0].arguments[1].$set.passwordResetOtpHash,
    sentCode,
  );
});

test("reset password atomically consumes a valid OTP", async (t) => {
  const otpHash = await bcrypt.hash("246810", 4);
  const user = {
    _id: "user-1",
    passwordResetOtpHash: otpHash,
    passwordResetOtpExpires: new Date(Date.now() + 60_000),
    passwordResetOtpAttempts: 0,
  };
  t.mock.method(User, "findOne", () => ({ select: async () => user }));
  const update = t.mock.method(User, "findOneAndUpdate", async (filter, changes) => {
    assert.equal(filter._id, "user-1");
    assert.equal(filter.passwordResetOtpHash, otpHash);
    assert.ok(filter.passwordResetOtpExpires.$gt instanceof Date);
    assert.deepEqual(changes.$unset, {
      passwordResetOtpHash: 1,
      passwordResetOtpExpires: 1,
      passwordResetOtpAttempts: 1,
      passwordResetRequestedAt: 1,
    });
    return { _id: "user-1" };
  });

  const res = response();
  await resetPassword(
    {
      body: {
        email: "TRAVELER@example.test",
        otp: "246810",
        password: "newPassword123",
      },
    },
    res,
  );

  assert.equal(res.statusCode, 200);
  assert.equal(update.mock.callCount(), 1);
  assert.match(res.body.message, /Đổi mật khẩu thành công/);
  assert.ok(await bcrypt.compare("newPassword123", update.mock.calls[0].arguments[1].$set.password));
});

test("login accepts the password saved by the reset OTP flow", async (t) => {
  const user = {
    _id: "user-1",
    email: "traveler@example.test",
    fullName: "Traveler",
    role: "traveler",
    status: "Active",
    lastLoginAt: new Date(),
    passwordResetOtpHash: await bcrypt.hash("246810", 4),
    passwordResetOtpExpires: new Date(Date.now() + 60_000),
    passwordResetOtpAttempts: 0,
    password: await bcrypt.hash("oldPassword123", 4),
  };
  t.mock.method(User, "findOne", (filter) => {
    assert.equal(filter.email, "traveler@example.test");
    return { select: async () => user };
  });
  t.mock.method(User, "findOneAndUpdate", async (_filter, changes) => {
    user.password = changes.$set.password;
    return user;
  });
  t.mock.method(jwt, "sign", () => "app-jwt");

  const resetRes = response();
  await resetPassword(
    {
      body: {
        email: "traveler@example.test",
        otp: "246810",
        password: "newPassword123",
      },
    },
    resetRes,
  );
  assert.equal(resetRes.statusCode, 200);

  const loginRes = response();
  await login(
    {
      body: {
        email: " TRAVELER@example.test ",
        password: "newPassword123",
      },
    },
    loginRes,
  );

  assert.equal(loginRes.statusCode, 200);
  assert.equal(loginRes.body.token, "app-jwt");
});

test("reset password increments failed OTP attempts", async (t) => {
  const user = {
    _id: "user-1",
    passwordResetOtpHash: await bcrypt.hash("246810", 4),
    passwordResetOtpExpires: new Date(Date.now() + 60_000),
    passwordResetOtpAttempts: 1,
  };
  t.mock.method(User, "findOne", () => ({ select: async () => user }));
  const update = t.mock.method(User, "updateOne", async (filter, changes) => {
    assert.equal(filter._id, "user-1");
    assert.deepEqual(changes, { $inc: { passwordResetOtpAttempts: 1 } });
    return { modifiedCount: 1 };
  });

  const res = response();
  await resetPassword(
    {
      body: {
        email: "traveler@example.test",
        otp: "000000",
        password: "newPassword123",
      },
    },
    res,
  );

  assert.equal(res.statusCode, 400);
  assert.equal(update.mock.callCount(), 1);
});
