const jwt = require('jsonwebtoken');

const TOKEN_LIFETIME = '7d';

function jwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET is not set');
  }
  return secret;
}

function signToken(user) {
  return jwt.sign({ id: user.id }, jwtSecret(), { expiresIn: TOKEN_LIFETIME });
}

function verifyToken(token) {
  return jwt.verify(token, jwtSecret());
}

module.exports = { signToken, verifyToken };
