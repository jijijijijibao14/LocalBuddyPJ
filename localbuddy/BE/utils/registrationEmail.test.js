const test = require("node:test");
const assert = require("node:assert/strict");
const { OAuth2Client } = require("google-auth-library");
const {
  sendPasswordResetOtp,
  sendRegistrationOtp,
} = require("./registrationEmail");

function setGmailEnvironment(t) {
  const keys = [
    "GMAIL_USER",
    "GMAIL_CLIENT_ID",
    "GMAIL_CLIENT_SECRET",
    "GMAIL_REFRESH_TOKEN",
    "GOOGLE_REDIRECT_URI",
  ];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  Object.assign(process.env, {
    GMAIL_USER: "sender@example.test",
    GMAIL_CLIENT_ID: "gmail-client-id",
    GMAIL_CLIENT_SECRET: "gmail-client-secret",
    GMAIL_REFRESH_TOKEN: "gmail-refresh-token",
    GOOGLE_REDIRECT_URI: "https://developers.google.com/oauthplayground",
  });
  t.after(() => {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  });
}

test("sends a base64url Gmail API message with the OAuth access token", async (t) => {
  setGmailEnvironment(t);
  t.mock.method(OAuth2Client.prototype, "getAccessToken", async () => ({
    token: "test-access-token",
  }));
  const fetch = t.mock.method(global, "fetch", async () => ({
    ok: true,
    status: 200,
  }));

  await sendRegistrationOtp("recipient@example.test", "<Traveler>", "123456");

  assert.equal(fetch.mock.callCount(), 1);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, "https://gmail.googleapis.com/gmail/v1/users/me/messages/send");
  assert.equal(options.headers.Authorization, "Bearer test-access-token");
  const raw = JSON.parse(options.body).raw;
  const mimeMessage = Buffer.from(raw, "base64url").toString("utf8");
  const htmlBody = mimeMessage.split("\r\n\r\n").at(-1);
  const decodedHtml = Buffer.from(htmlBody, "base64").toString("utf8");
  assert.match(mimeMessage, /To: recipient@example\.test/);
  assert.match(decodedHtml, /&lt;Traveler&gt;/);
  assert.match(decodedHtml, /123456/);
});

test("reports missing Gmail API permission without exposing tokens", async (t) => {
  setGmailEnvironment(t);
  t.mock.method(OAuth2Client.prototype, "getAccessToken", async () => ({
    token: "test-access-token",
  }));
  t.mock.method(global, "fetch", async () => ({
    ok: false,
    status: 403,
  }));

  await assert.rejects(
    sendRegistrationOtp("recipient@example.test", "Traveler", "123456"),
    /Gmail API từ chối quyền gửi/,
  );
});

test("sends a password reset OTP in the Gmail message", async (t) => {
  setGmailEnvironment(t);
  t.mock.method(OAuth2Client.prototype, "getAccessToken", async () => ({
    token: "test-access-token",
  }));
  const fetch = t.mock.method(global, "fetch", async () => ({
    ok: true,
    status: 200,
  }));

  await sendPasswordResetOtp(
    "recipient@example.test",
    "<Traveler>",
    "123456",
  );

  const body = JSON.parse(fetch.mock.calls[0].arguments[1].body);
  const mimeMessage = Buffer.from(body.raw, "base64url").toString("utf8");
  const html = Buffer.from(mimeMessage.split("\r\n\r\n").at(-1), "base64").toString("utf8");
  const encodedSubject = mimeMessage.match(/Subject: =\?UTF-8\?B\?(.+?)\?=/)[1];
  assert.equal(Buffer.from(encodedSubject, "base64").toString("utf8"), "Mã OTP đặt lại mật khẩu Local Buddy");
  assert.match(html, /123456/);
  assert.match(html, /10 phút/);
  assert.match(html, /&lt;Traveler&gt;/);
});
