const { getEnv } = require('./config/env');
const { connectDB } = require('./config/db');
const { createApp } = require('./app');

async function startServer() {
  const env = getEnv();

  try {
    if (env.mongodbUri) {
      await connectDB(env.mongodbUri);
      console.log('[GoalMate] Connected to MongoDB Atlas');
    } else {
      console.warn(
        '[GoalMate] MONGODB_URI is not set in .env. Database operations will fail until configured.'
      );
    }
  } catch (err) {
    console.error('[GoalMate] MongoDB connection error:', err.message);
  }

  const app = createApp();
  app.listen(env.port, () => {
    console.log(`[GoalMate] Server running at http://localhost:${env.port}`);
  });
}

startServer();
