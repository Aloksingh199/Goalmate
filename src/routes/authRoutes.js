const express = require('express');
const { z } = require('zod');
const User = require('../models/User');
const Session = require('../models/Session');
const { validateBody } = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const {
  hashPassword,
  verifyPassword,
  hashSessionToken,
  createSession,
  deleteSession,
  extractToken,
  setSessionCookie,
  clearSessionCookie,
} = require('../utils/auth');

const router = express.Router();

const usernameField = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Username must be at least 3 characters')
  .max(30, 'Username must be at most 30 characters')
  .regex(
    /^[a-z0-9_.-]+$/,
    'Username may only contain letters, numbers, dots, underscores, and hyphens'
  );

const registerSchema = z.object({
  username: usernameField,
  password: z
    .string()
    .min(6, 'Password must be at least 6 characters')
    .max(128, 'Password must be at most 128 characters'),
  name: z.string().trim().min(1).max(120).optional(),
});

const loginSchema = z.object({
  username: z.string().trim().toLowerCase().min(1, 'Username is required').max(30),
  password: z.string().min(1, 'Password is required').max(128),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required').max(128),
  newPassword: z
    .string()
    .min(6, 'New password must be at least 6 characters')
    .max(128, 'New password must be at most 128 characters'),
});

router.post('/register', validateBody(registerSchema), async (req, res, next) => {
  try {
    const { username, password, name } = req.validatedBody;

    const existing = await User.findOne({ username }).lean();
    if (existing) {
      return res.status(409).json({
        error: 'That username is already taken. Please choose another.',
        code: 'USERNAME_TAKEN',
      });
    }

    const passwordHash = await hashPassword(password);
    let user;
    try {
      user = await User.create({
        username,
        passwordHash,
        name: name || username,
        bio: 'Dream It. Plan It. Achieve It.',
      });
    } catch (err) {
      if (
        err &&
        err.code === 11000 &&
        (err.keyPattern?.username || err.keyValue?.username !== undefined)
      ) {
        return res.status(409).json({
          error: 'That username is already taken. Please choose another.',
          code: 'USERNAME_TAKEN',
        });
      }
      throw err;
    }

    const { token, expiresAt } = await createSession(user._id);
    setSessionCookie(res, req, token, expiresAt);

    return res.status(201).json({
      user: user.toJSON(),
      token,
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/login', validateBody(loginSchema), async (req, res, next) => {
  try {
    const { username, password } = req.validatedBody;

    const user = await User.findOne({ username }).select('+passwordHash');
    if (!user) {
      return res.status(401).json({
        error: 'Invalid username or password.',
        code: 'INVALID_CREDENTIALS',
      });
    }

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({
        error: 'Invalid username or password.',
        code: 'INVALID_CREDENTIALS',
      });
    }

    const { token, expiresAt } = await createSession(user._id);
    setSessionCookie(res, req, token, expiresAt);

    return res.json({
      user: user.toJSON(),
      token,
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/logout', async (req, res, next) => {
  try {
    const token = extractToken(req);
    await deleteSession(token);
    clearSessionCookie(res, req);
    return res.json({ message: 'Signed out successfully.' });
  } catch (err) {
    return next(err);
  }
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

router.post(
  '/change-password',
  requireAuth,
  validateBody(changePasswordSchema),
  async (req, res, next) => {
    try {
      const { currentPassword, newPassword } = req.validatedBody;
      const user = await User.findById(req.user._id).select('+passwordHash');
      if (!user) {
        return res.status(404).json({ error: 'User not found.' });
      }

      const valid = await verifyPassword(currentPassword, user.passwordHash);
      if (!valid) {
        return res.status(401).json({
          error: 'Current password is incorrect.',
          code: 'INVALID_CREDENTIALS',
        });
      }

      user.passwordHash = await hashPassword(newPassword);
      await user.save();

      // Revoke other active sessions for this user while keeping the current session alive
      const currentTokenHash = hashSessionToken(req.sessionToken);
      await Session.deleteMany({
        userId: user._id,
        tokenHash: { $ne: currentTokenHash },
      });

      return res.json({ message: 'Password updated successfully.' });
    } catch (err) {
      return next(err);
    }
  }
);

module.exports = router;
