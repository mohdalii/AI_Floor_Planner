const mongoose = require('mongoose');

function notFound(req, res) {
  res.status(404).json({ message: `Not found: ${req.method} ${req.originalUrl}` });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let status = err.status || 500;
  let message = err.message || 'Something went wrong.';

  if (err instanceof mongoose.Error.ValidationError) {
    status = 400;
    message = Object.values(err.errors).map((e) => e.message).join(' ');
  } else if (err instanceof mongoose.Error.CastError) {
    status = 404;
    message = 'Plan not found.';
  } else if (err.type === 'entity.too.large') {
    status = 413;
    message = 'Request is too large.';
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    message = 'Request body is not valid JSON.';
  }

  if (status === 500) {
    console.error(err);
  }
  res.status(status).json({ message });
}

module.exports = { notFound, errorHandler };
