const crypto = require("crypto");

function getConfig() {
  const baseUrl = (process.env.IDSWYFT_BASE_URL || "").trim().replace(/\/+$/, "");
  const apiKey = (process.env.IDSWYFT_API_KEY || "").trim();
  const sandbox = String(process.env.IDSWYFT_SANDBOX || "false").toLowerCase() === "true";
  const verificationMode = process.env.IDSWYFT_VERIFICATION_MODE || "full";
  const hostedPageBaseUrl = (process.env.IDSWYFT_FRONTEND_URL || baseUrl).trim().replace(/\/+$/, "");

  if (!baseUrl || !apiKey) {
    const error = new Error("Idswyft chưa được cấu hình. Hãy thiết lập IDSWYFT_BASE_URL và IDSWYFT_API_KEY.");
    error.code = "IDSWYFT_NOT_CONFIGURED";
    throw error;
  }

  let parsed;
  try {
    parsed = new URL(baseUrl);
  } catch {
    const error = new Error("IDSWYFT_BASE_URL không hợp lệ.");
    error.code = "IDSWYFT_INVALID_URL";
    throw error;
  }

  if (!["http:", "https:"].includes(parsed.protocol)) {
    const error = new Error("IDSWYFT_BASE_URL phải sử dụng HTTP hoặc HTTPS.");
    error.code = "IDSWYFT_INVALID_URL";
    throw error;
  }

  const isLoopbackHost = ["localhost", "127.0.0.1", "::1"].includes(parsed.hostname);
  if (parsed.protocol !== "https:" && !isLoopbackHost) {
    const error = new Error("Idswyft phải sử dụng HTTPS, ngoại trừ localhost khi phát triển.");
    error.code = "IDSWYFT_HTTPS_REQUIRED";
    throw error;
  }
  if ((process.env.NODE_ENV === "production" || process.env.RENDER === "true") && parsed.protocol !== "https:") {
    const error = new Error("Idswyft production phải sử dụng HTTPS.");
    error.code = "IDSWYFT_HTTPS_REQUIRED";
    throw error;
  }

  if ((process.env.NODE_ENV === "production" || process.env.RENDER === "true") && sandbox) {
    const error = new Error("Không được bật Idswyft Sandbox trong môi trường production.");
    error.code = "IDSWYFT_SANDBOX_IN_PRODUCTION";
    throw error;
  }

  if (!["full", "document_only", "identity", "age_only"].includes(verificationMode)) {
    const error = new Error("IDSWYFT_VERIFICATION_MODE không hợp lệ.");
    error.code = "IDSWYFT_INVALID_MODE";
    throw error;
  }

  let hostedUrl;
  try {
    hostedUrl = new URL(hostedPageBaseUrl);
  } catch {
    const error = new Error("IDSWYFT_FRONTEND_URL không hợp lệ.");
    error.code = "IDSWYFT_INVALID_URL";
    throw error;
  }
  if (!['http:', 'https:'].includes(hostedUrl.protocol)) {
    const error = new Error("IDSWYFT_FRONTEND_URL phải sử dụng HTTP hoặc HTTPS.");
    error.code = "IDSWYFT_INVALID_URL";
    throw error;
  }
  const hostedLoopback = ["localhost", "127.0.0.1", "::1"].includes(hostedUrl.hostname);
  if (hostedUrl.protocol !== "https:" && !hostedLoopback && (process.env.NODE_ENV === "production" || process.env.RENDER === "true")) {
    const error = new Error("Idswyft hosted page trong production phải sử dụng HTTPS.");
    error.code = "IDSWYFT_HTTPS_REQUIRED";
    throw error;
  }
  if ((process.env.NODE_ENV === "production" || process.env.RENDER === "true") && hostedLoopback) {
    const error = new Error("IDSWYFT_FRONTEND_URL không được là localhost trong production.");
    error.code = "IDSWYFT_INVALID_URL";
    throw error;
  }

  return { baseUrl, apiKey, sandbox, verificationMode, hostedPageBaseUrl };
}

async function requestIdswyft(path, options = {}) {
  const config = getConfig();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);

  try {
    const response = await fetch(`${config.baseUrl}${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "X-API-Key": config.apiKey,
        ...(options.headers || {}),
      },
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.success === false) {
      const error = new Error(
        typeof payload.message === "string"
          ? payload.message
          : `Idswyft trả về HTTP ${response.status}.`,
      );
      error.status = response.status;
      error.code = payload.code || "IDSWYFT_REQUEST_FAILED";
      throw error;
    }
    return payload;
  } catch (error) {
    if (error.name === "AbortError") {
      const timeoutError = new Error("Idswyft không phản hồi trong thời gian cho phép.");
      timeoutError.code = "IDSWYFT_TIMEOUT";
      throw timeoutError;
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function initializeVerification({ providerUserId }) {
  const config = getConfig();
  const payload = await requestIdswyft("/api/v2/verify/initialize", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": crypto.randomUUID(),
    },
    body: JSON.stringify({
      user_id: providerUserId,
      sandbox: config.sandbox,
      verification_mode: config.verificationMode,
      document_type: "national_id",
      issuing_country: "VN",
    }),
  });

  if (
    !payload.verification_id ||
    !payload.session_token ||
    typeof payload.session_token !== "string"
  ) {
    const error = new Error("Idswyft trả về dữ liệu khởi tạo phiên không đầy đủ.");
    error.code = "IDSWYFT_INVALID_RESPONSE";
    throw error;
  }

  // Build the hosted URL from our trusted configured origin; do not trust a
  // redirect host supplied by the upstream response.
  const verificationUrl = new URL("/user-verification", config.hostedPageBaseUrl);
  verificationUrl.searchParams.set("session", payload.session_token);

  return {
    verificationId: payload.verification_id,
    verificationUrl: verificationUrl.toString(),
    providerStatus: payload.status || "AWAITING_FRONT",
    verificationMode: payload.verification_mode || config.verificationMode,
    sandbox: config.sandbox,
  };
}

async function getVerificationStatus(verificationId) {
  return requestIdswyft(
    `/api/v2/verify/${encodeURIComponent(verificationId)}/status`,
    { method: "GET" },
  );
}

module.exports = {
  getConfig,
  initializeVerification,
  getVerificationStatus,
};
