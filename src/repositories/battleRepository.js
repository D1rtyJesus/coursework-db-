class BattleRepository {
  constructor(prisma) {
    this.prisma = prisma;
  }

  async findArmyWithTheater(armyId) {
    return this.prisma.armies.findUnique({
      where: { army_id: armyId },
      include: { theaters: true },
    });
  }

  async findBattleById(battleId, { includeDeleted = false } = {}) {
    return this.prisma.battles.findFirst({
      where: {
        battle_id: battleId,
        ...(includeDeleted ? {} : { deleted_at: null }),
      },
      include: {
        armies: { include: { theaters: true, commanders: true } },
        provinces: { include: { strategic_regions: true } },
        countries: true,
        battle_template_participation: { include: { division_templates: true } },
        battle_equipment_losses: { include: { equipment_types: true } },
      },
    });
  }

  async createBattleTransaction(payload) {
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.battles.create({
        data: {
          army_id: payload.army_id,
          province_id: payload.province_id,
          enemy_country_id: payload.enemy_country_id,
          started_at: new Date(payload.started_at),
          ended_at: new Date(payload.ended_at),
          combat_role: payload.combat_role,
          outcome: payload.outcome,
          friendly_divisions_count: payload.friendly_divisions_count,
          enemy_divisions_count: payload.enemy_divisions_count,
          friendly_manpower_lost: payload.friendly_manpower_lost ?? 0,
          enemy_manpower_lost: payload.enemy_manpower_lost ?? 0,
          air_support_bonus: payload.air_support_bonus ?? 0,
        },
      });

      if (payload.template_participations && payload.template_participations.length > 0) {
        await tx.battle_template_participation.createMany({
          data: payload.template_participations.map((item) => ({
            battle_id: created.battle_id,
            template_id: item.template_id,
            divisions_engaged: item.divisions_engaged,
            template_manpower_lost: item.template_manpower_lost ?? 0,
          })),
        });
      }

      if (payload.equipment_losses && payload.equipment_losses.length > 0) {
        await tx.battle_equipment_losses.createMany({
          data: payload.equipment_losses.map((item) => ({
            battle_id: created.battle_id,
            equipment_id: item.equipment_id,
            side: item.side,
            loss_reason: item.loss_reason,
            quantity_lost: item.quantity_lost,
          })),
        });
      }

      return tx.battles.findUnique({
        where: { battle_id: created.battle_id },
        include: {
          armies: { include: { theaters: true } },
          provinces: true,
          countries: true,
          battle_template_participation: { include: { division_templates: true } },
          battle_equipment_losses: { include: { equipment_types: true } },
        },
      });
    });
  }

  async updateBattleOptimistic(battleId, payload) {
    return this.prisma.$transaction(async (tx) => {
      const updateData = {
        version: { increment: 1 },
        updated_at: new Date(),
      };
      if (payload.outcome !== undefined) updateData.outcome = payload.outcome;
      if (payload.friendly_manpower_lost !== undefined) {
        updateData.friendly_manpower_lost = payload.friendly_manpower_lost;
      }
      if (payload.enemy_manpower_lost !== undefined) {
        updateData.enemy_manpower_lost = payload.enemy_manpower_lost;
      }

      // WHERE включає version для захисту від race condition (оптимістичне блокування)
      const res = await tx.battles.updateMany({
        where: {
          battle_id: battleId,
          version: payload.expected_version,
          deleted_at: null,
        },
        data: updateData,
      });

      if (res.count === 0) {
        return null;
      }

      if (payload.additional_equipment_loss) {
        const loss = payload.additional_equipment_loss;
        await tx.battle_equipment_losses.upsert({
          where: {
            battle_id_equipment_id_side_loss_reason: {
              battle_id: battleId,
              equipment_id: loss.equipment_id,
              side: loss.side,
              loss_reason: loss.loss_reason,
            },
          },
          update: {
            quantity_lost: { increment: loss.quantity_lost },
          },
          create: {
            battle_id: battleId,
            equipment_id: loss.equipment_id,
            side: loss.side,
            loss_reason: loss.loss_reason,
            quantity_lost: loss.quantity_lost,
          },
        });
      }

      return tx.battles.findUnique({
        where: { battle_id: battleId },
        include: {
          battle_equipment_losses: { include: { equipment_types: true } },
        },
      });
    });
  }

  async softDeleteBattle(battleId) {
    const res = await this.prisma.battles.updateMany({
      where: { battle_id: battleId, deleted_at: null },
      data: { deleted_at: new Date(), updated_at: new Date() },
    });
    return res.count > 0;
  }

  async hardDeleteBattle(battleId) {
    const existing = await this.prisma.battles.findUnique({ where: { battle_id: battleId } });
    if (!existing) return false;
    await this.prisma.battles.delete({ where: { battle_id: battleId } });
    return true;
  }

  // Простий SELECT #1: фільтрація по армії/результату з сортуванням і пагінацією
  async listBattles({ armyId, outcome, limit = 10, offset = 0 } = {}) {
    return this.prisma.battles.findMany({
      where: {
        deleted_at: null,
        ...(armyId ? { army_id: armyId } : {}),
        ...(outcome ? { outcome } : {}),
      },
      include: {
        armies: { select: { name: true } },
        provinces: { select: { name: true, terrain_type: true } },
      },
      orderBy: { started_at: 'desc' },
      take: limit,
      skip: offset,
    });
  }

  // Простий SELECT #2: пошук провінцій за назвою або типом місцевості (JOIN 2 таблиць)
  async searchProvinces({ query = '', terrainType } = {}) {
    return this.prisma.provinces.findMany({
      where: {
        ...(query ? { name: { contains: query, mode: 'insensitive' } } : {}),
        ...(terrainType ? { terrain_type: terrainType } : {}),
      },
      include: {
        strategic_regions: { select: { name: true, climate: true } },
      },
      orderBy: { name: 'asc' },
    });
  }

  // Простий SELECT #3: активна техніка за категорією з сортуванням по IC
  async listEquipment({ category, includeObsolete = false } = {}) {
    return this.prisma.equipment_types.findMany({
      where: {
        ...(category ? { category } : {}),
        ...(includeObsolete ? {} : { is_obsolete: false }),
      },
      orderBy: { production_cost_ic: 'desc' },
    });
  }

  // Простий SELECT #4: шаблони дивізій країни з даними країни (JOIN)
  async listTemplatesByCountry(countryTag) {
    return this.prisma.division_templates.findMany({
      where: {
        countries: { country_tag: countryTag.toUpperCase() },
      },
      include: {
        countries: { select: { country_tag: true, name: true } },
      },
      orderBy: { combat_width: 'desc' },
    });
  }
}

module.exports = { BattleRepository };
