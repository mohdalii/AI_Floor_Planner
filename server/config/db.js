const mongoose = require('mongoose');

const RETRY_MS = 5000;

// Connects in the background and keeps retrying, so accounts and saved plans
// start working as soon as the database comes up - for example when the
// database and the server are started at the same time. Mongoose does not
// retry a failed first connection by itself.
async function connectDatabase(uri) {
  if (!uri) {
    console.warn('MONGODB_URI is not set - accounts and saved plans are disabled.');
    return false;
  }
  for (let attempt = 1; ; attempt += 1) {
    try {
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
      console.log(`MongoDB connected (${mongoose.connection.name})`);
      return true;
    } catch (error) {
      if (attempt === 1) {
        console.warn(`Could not connect to MongoDB: ${error.message}`);
        console.warn('Accounts and saved plans are disabled until the database is reachable - retrying.');
      }
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
    }
  }
}

function isDatabaseConnected() {
  return mongoose.connection.readyState === 1;
}

module.exports = { connectDatabase, isDatabaseConnected };
