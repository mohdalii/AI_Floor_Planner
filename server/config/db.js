const mongoose = require('mongoose');

async function connectDatabase(uri) {
  if (!uri) {
    console.warn('MONGODB_URI is not set - accounts and saved plans are disabled.');
    return false;
  }
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    console.log(`MongoDB connected (${mongoose.connection.name})`);
    return true;
  } catch (error) {
    console.warn(`Could not connect to MongoDB: ${error.message}`);
    console.warn('Accounts and saved plans are disabled until the database is reachable.');
    return false;
  }
}

function isDatabaseConnected() {
  return mongoose.connection.readyState === 1;
}

module.exports = { connectDatabase, isDatabaseConnected };
