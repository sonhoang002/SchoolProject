import { createApp } from './app.js';
import { config } from './config.js';
import { closePools } from './db.js';

const app = createApp();
const server = app.listen(config.PORT, () => {
  console.log(`Campus Library API listening on http://localhost:${config.PORT}`);
});

async function shutdown() {
  server.close();
  await closePools();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
