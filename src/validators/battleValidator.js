const { ValidationError } = require('../errors/AppError');

const VALID_ROLES = new Set(['attacker', 'defender']);
const VALID_OUTCOMES = new Set(['victory', 'defeat', 'retreat']);
const VALID_SIDES = new Set(['friendly', 'enemy']);
const VALID_REASONS = new Set(['combat', 'attrition', 'captured', 'shot_down']);

function validateCreateBattlePayload(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new ValidationError('Battle payload is required');
  }

  const requiredIds = ['army_id', 'province_id', 'enemy_country_id'];
  for (const field of requiredIds) {
    if (!Number.isInteger(payload[field]) || payload[field] <= 0) {
      throw new ValidationError(`${field} must be a positive integer`);
    }
  }

  const startedAt = new Date(payload.started_at);
  const endedAt = new Date(payload.ended_at);
  if (Number.isNaN(startedAt.getTime()) || Number.isNaN(endedAt.getTime())) {
    throw new ValidationError('started_at and ended_at must be valid ISO dates');
  }
  if (endedAt < startedAt) {
    throw new ValidationError('ended_at cannot be earlier than started_at');
  }

  if (!VALID_ROLES.has(payload.combat_role)) {
    throw new ValidationError('combat_role must be attacker or defender');
  }
  if (!VALID_OUTCOMES.has(payload.outcome)) {
    throw new ValidationError('outcome must be victory, defeat, or retreat');
  }

  if (!Number.isInteger(payload.friendly_divisions_count) || payload.friendly_divisions_count < 1) {
    throw new ValidationError('friendly_divisions_count must be >= 1');
  }
  if (!Number.isInteger(payload.enemy_divisions_count) || payload.enemy_divisions_count < 1) {
    throw new ValidationError('enemy_divisions_count must be >= 1');
  }

  const friendlyMp = payload.friendly_manpower_lost ?? 0;
  const enemyMp = payload.enemy_manpower_lost ?? 0;
  if (!Number.isInteger(friendlyMp) || friendlyMp < 0 || !Number.isInteger(enemyMp) || enemyMp < 0) {
    throw new ValidationError('manpower losses must be non-negative integers');
  }

  const airBonus = Number(payload.air_support_bonus ?? 0);
  if (Number.isNaN(airBonus) || airBonus < 0 || airBonus > 0.5) {
    throw new ValidationError('air_support_bonus must be between 0.00 and 0.50');
  }

  const templates = payload.template_participations ?? [];
  const seenTemplates = new Set();
  for (const item of templates) {
    if (!Number.isInteger(item.template_id) || item.template_id <= 0) {
      throw new ValidationError('Each template_participation requires a positive template_id');
    }
    if (seenTemplates.has(item.template_id)) {
      throw new ValidationError(`Duplicate template_id ${item.template_id} in battle payload`);
    }
    seenTemplates.add(item.template_id);
    if (!Number.isInteger(item.divisions_engaged) || item.divisions_engaged < 1) {
      throw new ValidationError('divisions_engaged must be >= 1');
    }
    const tplMp = item.template_manpower_lost ?? 0;
    if (!Number.isInteger(tplMp) || tplMp < 0) {
      throw new ValidationError('template_manpower_lost must be >= 0');
    }
  }

  const losses = payload.equipment_losses ?? [];
  const seenLossKeys = new Set();
  for (const item of losses) {
    if (!Number.isInteger(item.equipment_id) || item.equipment_id <= 0) {
      throw new ValidationError('Each equipment_loss requires a positive equipment_id');
    }
    if (!VALID_SIDES.has(item.side)) {
      throw new ValidationError('equipment_loss side must be friendly or enemy');
    }
    if (!VALID_REASONS.has(item.loss_reason)) {
      throw new ValidationError('equipment_loss loss_reason must be combat, attrition, captured, or shot_down');
    }
    if (!Number.isInteger(item.quantity_lost) || item.quantity_lost < 1) {
      throw new ValidationError('quantity_lost must be >= 1');
    }
    const key = `${item.equipment_id}:${item.side}:${item.loss_reason}`;
    if (seenLossKeys.has(key)) {
      throw new ValidationError(`Duplicate equipment loss entry (${key})`);
    }
    seenLossKeys.add(key);
  }
}

function validateUpdateBattlePayload(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new ValidationError('Update payload is required');
  }
  if (!Number.isInteger(payload.expected_version) || payload.expected_version < 1) {
    throw new ValidationError('expected_version must be a positive integer');
  }
  if (payload.outcome !== undefined && !VALID_OUTCOMES.has(payload.outcome)) {
    throw new ValidationError('outcome must be victory, defeat, or retreat');
  }
  if (payload.friendly_manpower_lost !== undefined && (!Number.isInteger(payload.friendly_manpower_lost) || payload.friendly_manpower_lost < 0)) {
    throw new ValidationError('friendly_manpower_lost must be >= 0');
  }
  if (payload.enemy_manpower_lost !== undefined && (!Number.isInteger(payload.enemy_manpower_lost) || payload.enemy_manpower_lost < 0)) {
    throw new ValidationError('enemy_manpower_lost must be >= 0');
  }
}

function calculateTotalIcCost(losses) {
  const sum = losses.reduce((acc, item) => acc + Number(item.quantity_lost) * Number(item.production_cost_ic), 0);
  return Math.round(sum * 100) / 100;
}

module.exports = {
  validateCreateBattlePayload,
  validateUpdateBattlePayload,
  calculateTotalIcCost,
};
