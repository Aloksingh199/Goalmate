function notFoundHandler(req, res) {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({
      error: `API route not found: ${req.method} ${req.originalUrl}`,
      code: 'NOT_FOUND',
    });
  }
  return res.status(404).send('Page not found');
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  const statusCode = err.statusCode || (err.name === 'ValidationError' ? 400 : 500);
  const message =
    statusCode >= 500 && process.env.NODE_ENV === 'production'
      ? 'Internal server error'
      : err.message || 'Internal server error';

  if (statusCode >= 500) {
    console.error('[GoalMate Error]', err);
  }

  return res.status(statusCode).json({
    error: message,
    code: err.code || (statusCode === 400 ? 'BAD_REQUEST' : 'INTERNAL_ERROR'),
  });
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
