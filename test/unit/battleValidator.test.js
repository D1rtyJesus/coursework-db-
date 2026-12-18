const test = require('node:test');
const assert = require('node:assert/strict');
const {
  validateCreateBattlePayload,
  validateUpdateBattlePayload,
  calculateTotalIcCost,
} = require('../../src/validators/battleValidator');
const { ValidationError } = require('../../src/errors/AppError');

const basePayload = {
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
};

test('validateCreateBattlePayload accepts a valid battle payload', () => {
  assert.doesNotThrow(() => validateCreateBattlePayload(basePayload));
});

test('validateCreateBattlePayload rejects ended_at earlier than started_at', () => {
  assert.throws(
    () => validateCreateBattlePayload({ ...basePayload, ended_at: '1943-03-01T00:00:00Z' }),
    ValidationError
  );
});

test('validateCreateBattlePayload rejects duplicate template_id entries', () => {
  assert.throws(
    () =>
      validateCreateBattlePayload({
        ...basePayload,
        template_participations: [
          { template_id: 1, divisions_engaged: 2, template_manpower_lost: 500 },
          { template_id: 1, divisions_engaged: 1, template_manpower_lost: 200 },
        ],
      }),
    ValidationError
  );
});

test('validateCreateBattlePayload rejects duplicate equipment loss keys', () => {
  assert.throws(
    () =>
      validateCreateBattlePayload({
        ...basePayload,
        equipment_losses: [
          { equipment_id: 4, side: 'friendly', loss_reason: 'combat', quantity_lost: 10 },
          { equipment_id: 4, side: 'friendly', loss_reason: 'combat', quantity_lost: 5 },
        ],
      }),
    ValidationError
  );
});

test('validateUpdateBattlePayload requires positive expected_version', () => {
  assert.throws(() => validateUpdateBattlePayload({ outcome: 'defeat' }), ValidationError);
  assert.doesNotThrow(() => validateUpdateBattlePayload({ expected_version: 1, outcome: 'defeat' }));
});

test('calculateTotalIcCost computes rounded IC cost', () => {
  const total = calculateTotalIcCost([
    { quantity_lost: 420, production_cost_ic: 0.58 },
    { quantity_lost: 28, production_cost_ic: 13.5 },
  ]);
  assert.equal(total, 621.6);
});
