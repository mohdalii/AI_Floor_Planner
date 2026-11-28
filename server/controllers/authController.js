const User = require('../models/User');
const HttpError = require('../utils/httpError');
const { signToken } = require('../utils/token');

function respond(res, status, user) {
  res.status(status).json({ token: signToken(user), user: user.toPublic() });
}

async function register(req, res) {
  const { name, email, password } = req.body || {};
  if (!name || !email || !password) {
    throw new HttpError(400, 'Name, email and password are required.');
  }
  if (String(password).length < 6) {
    throw new HttpError(400, 'Password must be at least 6 characters.');
  }
  if (await User.exists({ email: String(email).toLowerCase().trim() })) {
    throw new HttpError(409, 'An account with this email already exists.');
  }
  const user = await User.create({ name, email, password });
  respond(res, 201, user);
}

async function login(req, res) {
  const { email, password } = req.body || {};
  if (!email || !password) {
    throw new HttpError(400, 'Email and password are required.');
  }
  const user = await User.findOne({ email: String(email).toLowerCase().trim() }).select('+password');
  if (!user || !(await user.checkPassword(String(password)))) {
    throw new HttpError(401, 'Incorrect email or password.');
  }
  respond(res, 200, user);
}

function me(req, res) {
  res.json({ user: req.user.toPublic() });
}

module.exports = { register, login, me };
