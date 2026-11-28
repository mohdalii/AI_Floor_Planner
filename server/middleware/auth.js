const User = require('../models/User');
const HttpError = require('../utils/httpError');
const { verifyToken } = require('../utils/token');

async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    throw new HttpError(401, 'Please log in to continue.');
  }

  let payload;
  try {
    payload = verifyToken(token);
  } catch {
    throw new HttpError(401, 'Your session has expired. Please log in again.');
  }

  const user = await User.findById(payload.id);
  if (!user) {
    throw new HttpError(401, 'This account no longer exists.');
  }
  req.user = user;
  next();
}

module.exports = { requireAuth };
