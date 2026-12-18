const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createTestPrisma, resetAndSeedDatabase } = require('./testDbHelper');
const { BattleRepository } = require('../../src/repositories/battleRepository');
const { AnalyticsRepository } = require('../../src/repositories/analyticsRepository');
const { BattleService } = require('../../src/services/battleService');

describe('Simple SELECT & Complex Analytical Queries', () => {
  let prisma;
  let service;

  before(async () => {
    prisma = createTestPrisma();
    service = new BattleService(new BattleRepository(prisma), new AnalyticsRepository(prisma));
  });

  beforeEach(async () => {
    await resetAndSeedDatabase(prisma);
  });

  after(async () => {
    await prisma.$disconnect();
  });

  it('lists battles with filter, ordering, and pagination', async () => {
    const page1 = await service.listBattles({ outcome: 'victory', limit: 2, offset: 0 });
    assert.equal(page1.length, 2);
    assert.ok(page1[0].started_at >= page1[1].started_at);
  });

  it('searches provinces by substring and terrain type', async () => {
    const desert = await service.searchProvinces({ terrainType: 'desert' });
    assert.equal(desert.length, 2);
    const kharkiv = await service.searchProvinces({ query: 'khar' });
    assert.equal(kharkiv.length, 1);
    assert.equal(kharkiv[0].name, 'Kharkiv');
    assert.equal(kharkiv[0].strategic_regions.climate, 'temperate');
  });

  it('filters obsolete equipment and lists templates by country tag', async () => {
    const activeEq = await service.listEquipment();
    assert.equal(activeEq.length, 7);
    const allEq = await service.listEquipment({ includeObsolete: true });
    assert.equal(allEq.length, 8);

    const gerTemplates = await service.listTemplatesByCountry('ger');
    assert.equal(gerTemplates.length, 3);
  });

  it('computes monthly IC loss by category with HAVING threshold', async () => {
    const rows = await service.getMonthlyIcLossByCategory(500);
    assert.ok(rows.length > 0);
    for (const row of rows) {
      assert.ok(row.total_ic_cost >= 500);
    }
    const kurskArmor = rows.find(
      (r) => r.battle_month === '1943-07' && r.category === 'armor' && r.side === 'enemy'
    );
    assert.equal(kurskArmor.total_ic_cost, 1998);
  });

  it('ranks top costly battles per theater using CTE and ROW_NUMBER', async () => {
    const top2 = await service.getTopCostlyBattlesPerTheater(2);
    const ostfront = top2.filter((r) => r.theater_name === 'Ostfront Theater');
    assert.equal(ostfront.length, 2);
    assert.equal(ostfront[0].province_name, 'Kursk');
    assert.equal(ostfront[0].rank_in_theater, 1);
  });

  it('computes army efficiency ranking and excludes soft-deleted battles', async () => {
    const beforeDelete = await service.getArmyEfficiencyRanking();
    assert.equal(beforeDelete.length, 6);
    assert.equal(beforeDelete[0].efficiency_rank, 1);

    await service.softDeleteBattle(8);
    const afterDelete = await service.getArmyEfficiencyRanking();
    assert.equal(afterDelete.length, 5);
  });
});
