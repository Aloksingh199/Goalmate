const mongoose = require('mongoose');
const { getEnv } = require('./env');

let isConnected = false;

async function connectDB(uriOverride) {
  const uri = uriOverride || getEnv().mongodbUri;
  if (!uri) {
    throw new Error(
      'MONGODB_URI is not configured. Set it in your .env file to connect to MongoDB Atlas.'
    );
  }

  if (mongoose.connection.readyState === 1) {
    isConnected = true;
    return mongoose.connection;
  }

  mongoose.set('strictQuery', true);

  await mongoose.connect(uri, {
    autoIndex: true,
    serverSelectionTimeoutMS: 10000,
  });

  isConnected = true;
  return mongoose.connection;
}

async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  isConnected = false;
}

function getDBStatus() {
  return {
    connected: isConnected && mongoose.connection.readyState === 1,
    readyState: mongoose.connection.readyState,
  };
}

module.exports = {
  connectDB,
  disconnectDB,
  getDBStatus,
};
