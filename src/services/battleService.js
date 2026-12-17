const {
  ValidationError,
  NotFoundError,
  ConflictError,
  OptimisticLockError,
} = require('../errors/AppError');
const {
  validateCreateBattlePayload,
  validateUpdateBattlePayload,
} = require('../validators/battleValidator');

class BattleService {
  constructor(battleRepo, analyticsRepo) {
    this.battleRepo = battleRepo;
    this.analyticsRepo = analyticsRepo;
  }

  async createBattle(payload) {
    validateCreateBattlePayload(payload);

    const army = await this.battleRepo.findArmyWithTheater(payload.army_id);
    if (!army) {
      throw new NotFoundError(`Army ${payload.army_id} not found`);
    }
    if (army.theaters.country_id === payload.enemy_country_id) {
      throw new ValidationError('A country cannot fight against itself');
    }

    try {
      return await this.battleRepo.createBattleTransaction(payload);
    } catch (err) {
      if (err && err.code === 'P2003') {
        throw new ValidationError('Referenced province, country, template, or equipment does not exist');
      }
      if (err && err.code === 'P2002') {
        throw new ConflictError('Duplicate unique entry in battle payload');
      }
      throw err;
    }
  }

  async updateBattle(battleId, payload) {
    validateUpdateBattlePayload(payload);

    const existing = await this.battleRepo.findBattleById(battleId);
    if (!existing) {
      throw new NotFoundError(`Battle ${battleId} not found or already deleted`);
    }

    const updated = await this.battleRepo.updateBattleOptimistic(battleId, payload);
    if (!updated) {
      throw new OptimisticLockError();
    }
    return updated;
  }

  async softDeleteBattle(battleId) {
    const deleted = await this.battleRepo.softDeleteBattle(battleId);
    if (!deleted) {
      throw new NotFoundError(`Active battle ${battleId} not found`);
    }
    return { battle_id: battleId, deleted: true, mode: 'soft' };
  }

  async hardDeleteBattle(battleId) {
    const deleted = await this.battleRepo.hardDeleteBattle(battleId);
    if (!deleted) {
      throw new NotFoundError(`Battle ${battleId} not found`);
    }
    return { battle_id: battleId, deleted: true, mode: 'hard' };
  }

  async getBattle(battleId) {
    const battle = await this.battleRepo.findBattleById(battleId);
    if (!battle) {
      throw new NotFoundError(`Battle ${battleId} not found`);
    }
    return battle;
  }

  listBattles(filters) {
    return this.battleRepo.listBattles(filters);
  }

  searchProvinces(filters) {
    return this.battleRepo.searchProvinces(filters);
  }

  listEquipment(filters) {
    return this.battleRepo.listEquipment(filters);
  }

  listTemplatesByCountry(countryTag) {
    return this.battleRepo.listTemplatesByCountry(countryTag);
  }

  getMonthlyIcLossByCategory(minIc) {
    return this.analyticsRepo.getMonthlyIcLossByCategory(minIc);
  }

  getTopCostlyBattlesPerTheater(topN) {
    return this.analyticsRepo.getTopCostlyBattlesPerTheater(topN);
  }

  getArmyEfficiencyRanking() {
    return this.analyticsRepo.getArmyEfficiencyRanking();
  }
}

module.exports = { BattleService };
