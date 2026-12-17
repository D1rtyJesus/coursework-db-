const { PrismaClient } = require('@prisma/client');

function createPrismaClient(databaseUrl) {
  if (databaseUrl) {
    return new PrismaClient({
      datasources: { db: { url: databaseUrl } },
    });
  }
  return new PrismaClient();
}

module.exports = { createPrismaClient };
