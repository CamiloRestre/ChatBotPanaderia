import crypto from "node:crypto";

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

function safeEqual(left, right) {
  const leftBuffer = Buffer.from(String(left || ""));
  const rightBuffer = Buffer.from(String(right || ""));
  return leftBuffer.length === rightBuffer.length &&
    crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function signingKey() {
  const key = process.env.ADMIN_SESSION_SECRET;
  if (!key || key.length < 32) {
    throw new Error("ADMIN_SESSION_SECRET debe tener al menos 32 caracteres.");
  }
  return key;
}

function sign(value) {
  return crypto.createHmac("sha256", signingKey()).update(value).digest("base64url");
}

export function isAdminAuthConfigured() {
  return Boolean(process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD) &&
    Boolean(process.env.ADMIN_SESSION_SECRET && process.env.ADMIN_SESSION_SECRET.length >= 32);
}

export function verifyAdminCredentials(username, password) {
  const expectedUsername = process.env.ADMIN_USERNAME;
  const expectedPassword = process.env.ADMIN_PASSWORD;
  return Boolean(expectedUsername && expectedPassword) &&
    safeEqual(username, expectedUsername) &&
    safeEqual(password, expectedPassword);
}

export function createAdminSession(username) {
  const payload = Buffer.from(JSON.stringify({
    username,
    csrf: crypto.randomBytes(32).toString("base64url"),
    expires: Date.now() + SESSION_TTL_MS
  })).toString("base64url");
  return { token: `${payload}.${sign(payload)}` };
}

export function verifyAdminSession(token) {
  if (!token || !isAdminAuthConfigured()) return null;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra) return null;

  try {
    if (!safeEqual(signature, sign(payload))) return null;
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!session.username || !session.csrf || !Number.isFinite(session.expires)) return null;
    if (session.expires <= Date.now()) return null;
    return session;
  } catch {
    return null;
  }
}

export function adminCookieName() {
  return "panaderia_admin";
}

export function adminCookieOptions(secure) {
  return [
    "Path=/api/admin",
    "HttpOnly",
    "SameSite=Strict",
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
    ...(secure ? ["Secure"] : [])
  ].join("; ");
}
