require('dotenv').config({ quiet: true });

const createApp = require('./app');
const { connectDatabase } = require('./config/db');

const PORT = Number(process.env.PORT) || 5000;

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET is not set. Copy server/.env.example to server/.env and fill it in.');
  process.exit(1);
}

connectDatabase(process.env.MONGODB_URI);

createApp().listen(PORT, () => {
  console.log(`API server listening on http://localhost:${PORT}`);
  console.log(`Plan generator expected at ${process.env.ML_SERVICE_URL || 'http://127.0.0.1:8000'}`);
});
