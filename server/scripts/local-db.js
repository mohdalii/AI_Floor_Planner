// Local MongoDB for development, for machines without MongoDB installed.
// Uses the mongod binary that mongodb-memory-server downloads and keeps the
// data in server/.data, so accounts and saved plans survive restarts.
const fs = require('fs');
const path = require('path');

const { MongoMemoryServer } = require('mongodb-memory-server');

const DB_PATH = path.join(__dirname, '..', '.data', 'db');
const PORT = Number(process.env.DB_PORT) || 27017;

async function main() {
  fs.mkdirSync(DB_PATH, { recursive: true });
  const mongo = await MongoMemoryServer.create({
    instance: { port: PORT, dbPath: DB_PATH, storageEngine: 'wiredTiger' },
  });
  console.log(`MongoDB running at ${mongo.getUri()}ai-floor-planner`);
  console.log(`Data is kept in ${DB_PATH}. Press Ctrl+C to stop.`);

  const stop = async () => {
    await mongo.stop({ doCleanup: false });
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

main().catch((error) => {
  console.error(`Could not start MongoDB: ${error.message}`);
  process.exit(1);
});
