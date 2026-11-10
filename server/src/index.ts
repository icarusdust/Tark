import { createApp } from './app.ts';
import { prisma } from './db.ts';
import { startJobs } from './services/jobs.ts';

const port = Number(process.env.PORT ?? 4000);
const server = createApp().listen(port, () => {
  console.log(`SmartBills API listening on http://localhost:${port}`);
});

const stopJobs = startJobs();

const shutdown = async () => {
  stopJobs();
  server.close();
  await prisma.$disconnect();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
