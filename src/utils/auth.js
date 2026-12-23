const crypto = require('crypto');
const Session = require('../models/Session');

const SESSION_COOKIE_NAME = 'goalmate_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const SCRYPT_KEYLEN = 64;

function hashPassword(password) {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, (err, derivedKey) => {
      if (err) return reject(err);
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

function verifyPassword(password, storedHash) {
  return new Promise((resolve) => {
    if (!storedHash || typeof storedHash !== 'string' || !storedHash.includes(':')) {
      return resolve(false);
    }
    const [salt, keyHex] = storedHash.split(':');
    if (!salt || !keyHex) return resolve(false);

    let keyBuf;
    try {
      keyBuf = Buffer.from(keyHex, 'hex');
    } catch {
      return resolve(false);
    }

    crypto.scrypt(password, salt, keyBuf.length, (err, derivedKey) => {
      if (err || derivedKey.length !== keyBuf.length) return resolve(false);
      resolve(crypto.timingSafeEqual(derivedKey, keyBuf));
    });
  });
}

function hashSessionToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

async function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await Session.create({
    tokenHash,
    userId,
    expiresAt,
  });

  return { token, expiresAt };
}

async function deleteSession(token) {
  if (!token) return;
  await Session.deleteOne({ tokenHash: hashSessionToken(token) });
}

async function findUserByToken(token) {
  if (!token) return null;
  const session = await Session.findOne({
    tokenHash: hashSessionToken(token),
    expiresAt: { $gt: new Date() },
  }).populate('userId');

  if (!session || !session.userId) return null;
  return session.userId;
}

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return cookies;

  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(val);
      } catch {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

function extractToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && typeof authHeader === 'string') {
    const parts = authHeader.split(' ');
    if (parts.length === 2 && parts[0] === 'Bearer' && parts[1].trim()) {
      return parts[1].trim();
    }
  }

  const cookies = parseCookies(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) {
    return cookies[SESSION_COOKIE_NAME];
  }

  return null;
}

function isSecureRequest(req) {
  return Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https');
}

function getCookieOptions(req, expiresAt) {
  const sameSiteEnv = (process.env.COOKIE_SAME_SITE || 'lax').toLowerCase();
  const sameSite = ['lax', 'strict', 'none'].includes(sameSiteEnv) ? sameSiteEnv : 'lax';
  const secure = sameSite === 'none' ? true : isSecureRequest(req);

  const opts = {
    httpOnly: true,
    sameSite,
    secure,
    path: '/',
  };
  if (expiresAt) {
    opts.expires = expiresAt;
  }
  return opts;
}

function setSessionCookie(res, req, token, expiresAt) {
  res.cookie(SESSION_COOKIE_NAME, token, getCookieOptions(req, expiresAt));
}

function clearSessionCookie(res, req) {
  res.clearCookie(SESSION_COOKIE_NAME, getCookieOptions(req));
}

module.exports = {
  SESSION_COOKIE_NAME,
  hashPassword,
  verifyPassword,
  hashSessionToken,
  createSession,
  deleteSession,
  findUserByToken,
  extractToken,
  setSessionCookie,
  clearSessionCookie,
};
