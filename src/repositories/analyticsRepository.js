class AnalyticsRepository {
  constructor(prisma) {
    this.prisma = prisma;
  }

  // Аналітичний запит #1: щомісячні втрати техніки в IC за категоріями (4 таблиці, DATE_TRUNC, GROUP BY + HAVING)
  async getMonthlyIcLossByCategory(minIcThreshold = 100) {
    return this.prisma.$queryRaw`
      SELECT
        TO_CHAR(DATE_TRUNC('month', b.started_at), 'YYYY-MM') AS battle_month,
        et.category,
        bel.side,
        COUNT(DISTINCT b.battle_id)::INT AS battles_count,
        SUM(bel.quantity_lost)::INT AS total_units,
        ROUND(SUM(bel.quantity_lost * et.production_cost_ic), 2)::FLOAT AS total_ic_cost
      FROM battles b
      INNER JOIN battle_equipment_losses bel ON bel.battle_id = b.battle_id
      INNER JOIN equipment_types et ON et.equipment_id = bel.equipment_id
      INNER JOIN armies a ON a.army_id = b.army_id
      WHERE b.deleted_at IS NULL
      GROUP BY DATE_TRUNC('month', b.started_at), et.category, bel.side
      HAVING SUM(bel.quantity_lost * et.production_cost_ic) >= ${Number(minIcThreshold)}
      ORDER BY battle_month DESC, total_ic_cost DESC
    `;
  }

  // Аналітичний запит #2: топ-3 найдорожчих боїв по кожному театру (CTE + ROW_NUMBER OVER PARTITION BY)
  async getTopCostlyBattlesPerTheater(topN = 3) {
    return this.prisma.$queryRaw`
      WITH battle_ic AS (
        SELECT
          t.theater_id,
          t.name AS theater_name,
          b.battle_id,
          p.name AS province_name,
          b.outcome,
          b.friendly_manpower_lost,
          COALESCE(ROUND(SUM(bel.quantity_lost * et.production_cost_ic), 2), 0)::FLOAT AS total_ic_lost,
          ROW_NUMBER() OVER (
            PARTITION BY t.theater_id
            ORDER BY COALESCE(SUM(bel.quantity_lost * et.production_cost_ic), 0) DESC, b.battle_id ASC
          )::INT AS rank_in_theater
        FROM theaters t
        INNER JOIN armies a ON a.theater_id = t.theater_id
        INNER JOIN battles b ON b.army_id = a.army_id AND b.deleted_at IS NULL
        INNER JOIN provinces p ON p.province_id = b.province_id
        LEFT JOIN battle_equipment_losses bel ON bel.battle_id = b.battle_id
        LEFT JOIN equipment_types et ON et.equipment_id = bel.equipment_id
        GROUP BY t.theater_id, t.name, b.battle_id, p.name, b.outcome, b.friendly_manpower_lost
      )
      SELECT
        theater_name,
        battle_id,
        province_name,
        outcome,
        friendly_manpower_lost,
        total_ic_lost,
        rank_in_theater
      FROM battle_ic
      WHERE rank_in_theater <= ${Number(topN)}
      ORDER BY theater_name ASC, rank_in_theater ASC
    `;
  }

  // Аналітичний запит #3: профіль ефективності армій із рангом та категорією (CTE + агрегації + RANK + CASE)
  async getArmyEfficiencyRanking() {
    return this.prisma.$queryRaw`
      WITH army_stats AS (
        SELECT
          a.army_id,
          a.name AS army_name,
          t.name AS theater_name,
          COALESCE(c.full_name, 'Unassigned') AS commander_name,
          COUNT(b.battle_id)::INT AS battles_fought,
          SUM(CASE WHEN b.outcome = 'victory' THEN 1 ELSE 0 END)::INT AS victories,
          SUM(b.friendly_manpower_lost)::INT AS total_friendly_mp,
          SUM(b.enemy_manpower_lost)::INT AS total_enemy_mp,
          ROUND(AVG(b.air_support_bonus), 2)::FLOAT AS avg_cas_bonus
        FROM armies a
        INNER JOIN theaters t ON t.theater_id = a.theater_id
        LEFT JOIN commanders c ON c.commander_id = a.commander_id
        INNER JOIN battles b ON b.army_id = a.army_id AND b.deleted_at IS NULL
        GROUP BY a.army_id, a.name, t.name, c.full_name
      )
      SELECT
        army_name,
        theater_name,
        commander_name,
        battles_fought,
        victories,
        total_friendly_mp,
        total_enemy_mp,
        ROUND(
          CASE WHEN total_friendly_mp = 0 THEN total_enemy_mp::NUMERIC
               ELSE total_enemy_mp::NUMERIC / total_friendly_mp
          END,
          2
        )::FLOAT AS kill_loss_ratio,
        avg_cas_bonus,
        RANK() OVER (
          ORDER BY (total_enemy_mp::NUMERIC / GREATEST(total_friendly_mp, 1)) DESC
        )::INT AS efficiency_rank,
        CASE
          WHEN total_enemy_mp::NUMERIC / GREATEST(total_friendly_mp, 1) >= 2.0 THEN 'Elite'
          WHEN total_enemy_mp::NUMERIC / GREATEST(total_friendly_mp, 1) >= 1.0 THEN 'Effective'
          ELSE 'Struggling'
        END AS performance_tier
      FROM army_stats
      ORDER BY efficiency_rank ASC, army_name ASC
    `;
  }
}

module.exports = { AnalyticsRepository };
