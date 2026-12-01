const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { protect } = require("./auth");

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

test("incomplete Local accounts can access both eKYC endpoints", async (t) => {
  t.mock.method(jwt, "verify", () => ({ id: "local-1" }));
  t.mock.method(User, "findById", async () => ({
    _id: "local-1",
    role: "local",
    status: "Active",
    fullName: "",
    phone: "",
    city: "",
    bio: "",
    languages: [],
    interests: [],
    kycStatus: "Not Started",
  }));

  for (const [method, path] of [
    ["POST", "/me/kyc/initialize"],
    ["GET", "/me/kyc/status"],
  ]) {
    let continued = false;
    const res = response();
    await protect(
      {
        headers: { authorization: "Bearer test-token" },
        baseUrl: "/api/users",
        path,
        method,
      },
      res,
      () => {
        continued = true;
      },
    );

    assert.equal(continued, true, `${method} ${path} should pass the onboarding gate`);
    assert.equal(res.statusCode, 200);
  }
});

test("incomplete Local accounts remain blocked from unrelated user endpoints", async (t) => {
  t.mock.method(jwt, "verify", () => ({ id: "local-1" }));
  t.mock.method(User, "findById", async () => ({
    _id: "local-1",
    role: "local",
    status: "Active",
    fullName: "",
    phone: "",
    city: "",
    bio: "",
    languages: [],
    interests: [],
    kycStatus: "Not Started",
  }));

  let continued = false;
  const res = response();
  await protect(
    {
      headers: { authorization: "Bearer test-token" },
      baseUrl: "/api/users",
      path: "/private-feature",
      method: "GET",
    },
    res,
    () => {
      continued = true;
    },
  );

  assert.equal(continued, false);
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.code, "ONBOARDING_REQUIRED");
});
