const { extractToken, findUserByToken } = require('../utils/auth');

async function requireAuth(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) {
      return res.status(401).json({
        error: 'Authentication required. Please sign in.',
        code: 'UNAUTHORIZED',
      });
    }

    const user = await findUserByToken(token);
    if (!user) {
      return res.status(401).json({
        error: 'Session expired or invalid. Please sign in again.',
        code: 'INVALID_SESSION',
      });
    }

    req.user = user;
    req.sessionToken = token;
    return next();
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  requireAuth,
};
