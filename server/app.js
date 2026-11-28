const fs = require('fs');
const path = require('path');

const cors = require('cors');
const express = require('express');

const { isDatabaseConnected } = require('./config/db');
const { errorHandler, notFound } = require('./middleware/errors');
const authRoutes = require('./routes/authRoutes');
const planRoutes = require('./routes/planRoutes');
const ml = require('./services/mlService');

const CLIENT_BUILD = path.join(__dirname, '..', 'client', 'dist');

function createApp() {
  const app = express();

  app.use(cors({ origin: process.env.CLIENT_URL || true }));
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', async (req, res) => {
    res.json({
      status: 'ok',
      database: isDatabaseConnected() ? 'connected' : 'disconnected',
      generator: await ml.health(),
    });
  });
  app.use('/api/auth', authRoutes);
  app.use('/api/plans', planRoutes);
  app.use('/api', notFound);

  // In production the built React app is served from here as well.
  if (fs.existsSync(CLIENT_BUILD)) {
    app.use(express.static(CLIENT_BUILD));
    app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(CLIENT_BUILD, 'index.html')));
  }

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = createApp;
