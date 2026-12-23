const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const { getEnv } = require('./config/env');
const { connectDB } = require('./config/db');
const { requireAuth } = require('./middleware/auth');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

const configRoutes = require('./routes/configRoutes');
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const goalRoutes = require('./routes/goalRoutes');
const taskRoutes = require('./routes/taskRoutes');
const progressRoutes = require('./routes/progressRoutes');
const reminderRoutes = require('./routes/reminderRoutes');
const expenseRoutes = require('./routes/expenseRoutes');
const udharRoutes = require('./routes/udharRoutes');
const aiRoutes = require('./routes/aiRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');

function createApp(options = {}) {
  const app = express();
  const env = getEnv();

  // Required behind Vercel/reverse proxies for accurate rate-limiting & secure cookies
  app.set('trust proxy', 1);

  if (options.aiClientOverride) {
    app.locals.aiClientOverride = options.aiClientOverride;
  }

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", 'https://cdn.jsdelivr.net'],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'https:', 'http:'],
          connectSrc: ["'self'"],
          frameSrc: ["'self'"],
        },
      },
    })
  );

  const allowedOrigins = env.clientOrigin
    ? env.clientOrigin
        .split(',')
        .map((o) => o.trim().replace(/\/+$/, ''))
        .filter(Boolean)
    : [];

  app.use(
    cors({
      origin: allowedOrigins.length > 0 ? allowedOrigins : true,
      credentials: true,
    })
  );

  app.use(express.json({ limit: '1mb' }));

  if (!options.disableRateLimit) {
    const apiLimiter = rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 500,
      standardHeaders: true,
      legacyHeaders: false,
    });
    app.use('/api/', apiLimiter);
  }

  // Public health & config routes (always responsive even before DB connects)
  app.use('/api', configRoutes);

  // Ensure MongoDB is connected on serverless cold starts for database-backed API routes
  app.use('/api', async (req, res, next) => {
    try {
      await connectDB();
      return next();
    } catch (err) {
      return res.status(503).json({
        error: 'Database connection failed. Check MONGODB_URI and Atlas network access.',
        code: 'DB_UNAVAILABLE',
      });
    }
  });

  app.use('/api/auth', authRoutes);

  // Protected API routes (unique username + password session required)
  app.use('/api/dashboard', requireAuth, dashboardRoutes);
  app.use('/api/users', requireAuth, userRoutes);
  app.use('/api/goals', requireAuth, goalRoutes);
  app.use('/api/tasks', requireAuth, taskRoutes);
  app.use('/api/progress', requireAuth, progressRoutes);
  app.use('/api/reminders', requireAuth, reminderRoutes);
  app.use('/api/expenses', requireAuth, expenseRoutes);
  app.use('/api/udhar', requireAuth, udharRoutes);
  app.use('/api/ai', requireAuth, aiRoutes);

  // Static frontend assets (keep manifest & service worker always fresh)
  const publicDir = path.resolve(__dirname, '../public');
  app.use(
    express.static(publicDir, {
      index: false,
      setHeaders(res, filePath) {
        if (filePath.endsWith('sw.js')) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          res.setHeader('Service-Worker-Allowed', '/');
        } else if (filePath.endsWith('manifest.json')) {
          res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache, must-revalidate');
        }
      },
    })
  );

  app.get('/dashboard', (req, res) => {
    res.sendFile(path.join(publicDir, 'dashboard.html'));
  });

  app.get('/', (req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
