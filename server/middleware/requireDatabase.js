const { isDatabaseConnected } = require('../config/db');
const HttpError = require('../utils/httpError');

function requireDatabase(req, res, next) {
  if (!isDatabaseConnected()) {
    throw new HttpError(503, 'Accounts and saved plans are unavailable because the database is not connected.');
  }
  next();
}

module.exports = requireDatabase;
