const { OAuth2Client } = require("google-auth-library");

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function createGmailOAuthClient() {
  const { GMAIL_USER, GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN } =
    process.env;
  if (!GMAIL_USER || !GMAIL_CLIENT_ID || !GMAIL_CLIENT_SECRET || !GMAIL_REFRESH_TOKEN) {
    throw new Error(
      "Gmail OAuth chưa được cấu hình. Cần GMAIL_USER, GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET và GMAIL_REFRESH_TOKEN.",
    );
  }

  const client = new OAuth2Client(
    GMAIL_CLIENT_ID,
    GMAIL_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI,
  );
  client.setCredentials({ refresh_token: GMAIL_REFRESH_TOKEN });
  return { client, sender: GMAIL_USER };
}

function buildRawMessage(sender, email, subjectText, html) {
  const subject = `=?UTF-8?B?${Buffer.from(subjectText).toString("base64")}?=`;
  const message = [
    `From: ${sender}`,
    `To: ${email}`,
    `Subject: ${subject}`,
    "MIME-Version: 1.0",
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(html, "utf8").toString("base64"),
  ].join("\r\n");
  return Buffer.from(message, "utf8").toString("base64url");
}

async function sendGmailMessage(email, subject, html) {
  const { client, sender } = createGmailOAuthClient();
  let accessToken;
  try {
    const tokenResult = await client.getAccessToken();
    accessToken = tokenResult && tokenResult.token;
  } catch {
    throw new Error(
      "Gmail OAuth không lấy được access token. Kiểm tra GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET và GMAIL_REFRESH_TOKEN.",
    );
  }
  if (!accessToken)
    throw new Error("Gmail OAuth không trả về access token.");

  let response;
  try {
    response = await fetch(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ raw: buildRawMessage(sender, email, subject, html) }),
        signal: AbortSignal.timeout(15000),
      },
    );
  } catch (error) {
    if (error.name === "TimeoutError" || error.name === "AbortError")
      throw new Error("Gửi OTP qua Gmail quá thời gian chờ. Vui lòng thử lại.");
    throw new Error("Không kết nối được Gmail API. Kiểm tra mạng và thử lại.");
  }

  if (!response.ok) {
    if (response.status === 401)
      throw new Error("Gmail OAuth từ chối token. Hãy cấp quyền Gmail lại và tạo refresh token mới.");
    if (response.status === 403)
      throw new Error("Gmail API từ chối quyền gửi. Kiểm tra Gmail API đã bật và scope gmail.send.");
    if (response.status === 429)
      throw new Error("Gmail đang giới hạn gửi thư. Vui lòng chờ rồi thử lại.");
    throw new Error(`Gmail API không gửi được thư (HTTP ${response.status}).`);
  }
}

async function sendRegistrationOtp(email, fullName, code) {
  const safeName = escapeHtml(fullName);
  const html = `<p>Xin chào ${safeName},</p><p>Mã xác minh đăng ký Local Buddy của bạn là:</p><p style="font-size:28px;font-weight:bold;letter-spacing:8px">${code}</p><p>Mã có hiệu lực trong 2 phút. Nếu bạn không yêu cầu đăng ký, hãy bỏ qua email này.</p>`;
  return sendGmailMessage(email, "Mã xác minh đăng ký Local Buddy", html);
}

async function sendPasswordResetOtp(email, fullName, code) {
  const safeName = escapeHtml(fullName);
  const html = `<p>Xin chào ${safeName},</p><p>Mã OTP đặt lại mật khẩu Local Buddy của bạn là:</p><p style="font-size:28px;font-weight:bold;letter-spacing:8px">${code}</p><p>Mã có hiệu lực trong 10 phút và chỉ dùng được một lần. Nếu bạn không yêu cầu, hãy bỏ qua email này.</p>`;
  return sendGmailMessage(email, "Mã OTP đặt lại mật khẩu Local Buddy", html);
}

module.exports = { sendRegistrationOtp, sendPasswordResetOtp };
