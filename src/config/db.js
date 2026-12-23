const mongoose = require('mongoose');
const { getEnv } = require('./env');

let connectionPromise = null;

async function connectDB(uriOverride) {
  const uri = uriOverride || getEnv().mongodbUri;
  if (!uri) {
    throw new Error(
      'MONGODB_URI is not configured. Set it in your environment variables to connect to MongoDB Atlas.'
    );
  }

  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (!connectionPromise) {
    mongoose.set('strictQuery', true);
    connectionPromise = mongoose
      .connect(uri, {
        autoIndex: true,
        serverSelectionTimeoutMS: 10000,
      })
      .then((m) => m.connection)
      .catch((err) => {
        connectionPromise = null;
        throw err;
      });
  }

  return connectionPromise;
}

async function disconnectDB() {
  connectionPromise = null;
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

function getDBStatus() {
  return {
    connected: mongoose.connection.readyState === 1,
    readyState: mongoose.connection.readyState,
  };
}

module.exports = {
  connectDB,
  disconnectDB,
  getDBStatus,
};
