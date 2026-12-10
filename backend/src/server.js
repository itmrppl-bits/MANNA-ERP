import mongoose from 'mongoose';
import { config } from './config.js';
import { createApp } from './app.js';
import { Company, User } from './models/index.js';

async function main() {
  mongoose.set('strictQuery', true);
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 8000 });
  console.log(`[db] connected to ${mongoose.connection.name}`);

  const companies = await Company.countDocuments();
  if (!(await User.estimatedDocumentCount())) {
    console.warn('[db] no users yet – run "npm run seed" in backend/ to create the starting data and users.');
  } else if (!companies) {
    console.warn('[db] this database was made before companies were added. Run "npm run seed:reset" to rebuild it.');
  } else {
    console.log(`[db] ${companies} compan${companies === 1 ? 'y' : 'ies'}, each in its own database`);
  }

  const app = createApp();
  const server = app.listen(config.port, () => console.log(`[api] Manna ERP API on http://127.0.0.1:${config.port}`));

  const stop = async () => {
    server.close();
    await mongoose.disconnect();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

main().catch((err) => {
  console.error('[api] could not start:', err.message);
  process.exit(1);
});
