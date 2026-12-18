const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createTestPrisma, resetAndSeedDatabase } = require('./testDbHelper');
const { BattleRepository } = require('../../src/repositories/battleRepository');
const { AnalyticsRepository } = require('../../src/repositories/analyticsRepository');
const { BattleService } = require('../../src/services/battleService');
const {
  ValidationError,
  NotFoundError,
  OptimisticLockError,
} = require('../../src/errors/AppError');

describe('Battle CRUD, Transactions, Optimistic Locking & Deletes', () => {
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

  it('creates a battle with templates and equipment losses in one transaction', async () => {
    const created = await service.createBattle({
      army_id: 1,
      province_id: 2,
      enemy_country_id: 2,
      started_at: '1943-03-04T05:00:00Z',
      ended_at: '1943-03-15T20:00:00Z',
      combat_role: 'attacker',
      outcome: 'victory',
      friendly_divisions_count: 6,
      enemy_divisions_count: 7,
      friendly_manpower_lost: 3400,
      enemy_manpower_lost: 9100,
      air_support_bonus: 0.22,
      template_participations: [
        { template_id: 2, divisions_engaged: 4, template_manpower_lost: 2100 },
        { template_id: 3, divisions_engaged: 2, template_manpower_lost: 1300 },
      ],
      equipment_losses: [
        { equipment_id: 4, side: 'friendly', loss_reason: 'combat', quantity_lost: 31 },
        { equipment_id: 1, side: 'enemy', loss_reason: 'captured', quantity_lost: 380 },
      ],
    });

    assert.equal(created.battle_id, 9);
    assert.equal(created.version, 1);
    assert.equal(created.battle_template_participation.length, 2);
    assert.equal(created.battle_equipment_losses.length, 2);
  });

  it('rolls back entire transaction when equipment_id foreign key is invalid', async () => {
    const countBefore = await prisma.battles.count();

    await assert.rejects(
      () =>
        service.createBattle({
          army_id: 1,
          province_id: 2,
          enemy_country_id: 2,
          started_at: '1943-03-04T05:00:00Z',
          ended_at: '1943-03-15T20:00:00Z',
          combat_role: 'attacker',
          outcome: 'victory',
          friendly_divisions_count: 4,
          enemy_divisions_count: 4,
          template_participations: [
            { template_id: 2, divisions_engaged: 4, template_manpower_lost: 1000 },
          ],
          equipment_losses: [
            { equipment_id: 99999, side: 'friendly', loss_reason: 'combat', quantity_lost: 10 },
          ],
        }),
      ValidationError
    );

    const countAfter = await prisma.battles.count();
    assert.equal(countAfter, countBefore);
  });

  it('rejects a battle where country fights against itself', async () => {
    await assert.rejects(
      () =>
        service.createBattle({
          army_id: 1,
          province_id: 1,
          enemy_country_id: 1,
          started_at: '1941-09-12T06:00:00Z',
          ended_at: '1941-09-13T06:00:00Z',
          combat_role: 'attacker',
          outcome: 'victory',
          friendly_divisions_count: 2,
          enemy_divisions_count: 2,
        }),
      ValidationError
    );
  });

  it('updates battle with optimistic locking and rejects stale version', async () => {
    const updated = await service.updateBattle(1, {
      expected_version: 1,
      friendly_manpower_lost: 4500,
      additional_equipment_loss: {
        equipment_id: 4,
        side: 'friendly',
        loss_reason: 'combat',
        quantity_lost: 5,
      },
    });

    assert.equal(updated.version, 2);
    assert.equal(updated.friendly_manpower_lost, 4500);
    const tankLoss = updated.battle_equipment_losses.find(
      (l) => l.equipment_id === 4 && l.side === 'friendly' && l.loss_reason === 'combat'
    );
    assert.equal(tankLoss.quantity_lost, 33);

    // Повторне оновлення зі старою версією 1 має кинути OptimisticLockError
    await assert.rejects(
      () =>
        service.updateBattle(1, {
          expected_version: 1,
          friendly_manpower_lost: 5000,
        }),
      OptimisticLockError
    );
  });

  it('soft deletes a battle and hides it from regular queries', async () => {
    const res = await service.softDeleteBattle(8);
    assert.equal(res.deleted, true);
    assert.equal(res.mode, 'soft');

    await assert.rejects(() => service.getBattle(8), NotFoundError);

    const activeBattles = await service.listBattles({ limit: 50 });
    assert.equal(activeBattles.length, 7);

    const rawRow = await prisma.battles.findUnique({ where: { battle_id: 8 } });
    assert.ok(rawRow.deleted_at instanceof Date);
  });

  it('hard deletes a battle and cascades removal to losses and template participations', async () => {
    const lossesBefore = await prisma.battle_equipment_losses.count({ where: { battle_id: 1 } });
    const tplBefore = await prisma.battle_template_participation.count({ where: { battle_id: 1 } });
    assert.ok(lossesBefore > 0);
    assert.ok(tplBefore > 0);

    const res = await service.hardDeleteBattle(1);
    assert.equal(res.deleted, true);
    assert.equal(res.mode, 'hard');

    const rawRow = await prisma.battles.findUnique({ where: { battle_id: 1 } });
    assert.equal(rawRow, null);
    assert.equal(await prisma.battle_equipment_losses.count({ where: { battle_id: 1 } }), 0);
    assert.equal(await prisma.battle_template_participation.count({ where: { battle_id: 1 } }), 0);
  });
});
