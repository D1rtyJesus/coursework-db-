require('dotenv').config();
const fs = require('node:fs');
const path = require('node:path');
const { createPrismaClient } = require('../../src/db/prisma');

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ||
  'postgresql://postgres:password123@localhost:5432/hoi4_coursework_test?schema=public';

function createTestPrisma() {
  return createPrismaClient(TEST_DB_URL);
}

async function resetAndSeedDatabase(prisma) {
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      battle_equipment_losses,
      battle_template_participation,
      battles,
      equipment_types,
      division_templates,
      provinces,
      strategic_regions,
      armies,
      commanders,
      theaters,
      countries,
      factions
    RESTART IDENTITY CASCADE;
  `);

  const seedSql = fs.readFileSync(
    path.join(__dirname, '..', '..', 'migrations', '003_seed_demo_data.sql'),
    'utf8'
  );
  // Виконуємо кожен INSERT-блок окремо, бо Prisma $executeRawUnsafe приймає одну команду за виклик
  const statements = seedSql
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  for (const stmt of statements) {
    await prisma.$executeRawUnsafe(stmt);
  }
}

module.exports = { createTestPrisma, resetAndSeedDatabase, TEST_DB_URL };
