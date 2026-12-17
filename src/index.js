require('dotenv').config();

const { createPrismaClient } = require('./db/prisma');
const { BattleRepository } = require('./repositories/battleRepository');
const { AnalyticsRepository } = require('./repositories/analyticsRepository');
const { BattleService } = require('./services/battleService');
const { createApp } = require('./app');

const port = Number(process.env.PORT || 3000);
const prisma = createPrismaClient();
const battleRepo = new BattleRepository(prisma);
const analyticsRepo = new AnalyticsRepository(prisma);
const battleService = new BattleService(battleRepo, analyticsRepo);
const app = createApp(battleService);

const server = app.listen(port, () => {
  console.log(`HoI4 Combat Log API listening on port ${port}`);
});

process.on('SIGINT', async () => {
  server.close();
  await prisma.$disconnect();
  process.exit(0);
});
