# Документація складних аналітичних запитів

Усі аналітичні запити реалізовані у [src/repositories/analyticsRepository.js](../src/repositories/analyticsRepository.js) через параметризовані `$queryRaw` (без ризику SQL-ін'єкцій) та автоматично виключають м'яко видалені битви (`deleted_at IS NULL`).

## Запит 1. Щомісячні втрати техніки в IC за категоріями

Бізнес-питання: у які місяці та на яких категоріях техніки (броня, авіація, піхота) сторони несли найбільші виробничі втрати в IC?

```sql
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
HAVING SUM(bel.quantity_lost * et.production_cost_ic) >= $1
ORDER BY battle_month DESC, total_ic_cost DESC;
```

Пояснення:
- Об'єднує 4 таблиці (`battles`, `battle_equipment_losses`, `equipment_types`, `armies`).
- Згортає дати до місяця через `DATE_TRUNC('month', b.started_at)` і рахує кількість боїв, одиниць техніки та вартість у IC.
- Відсікає дрібні втрати через `HAVING` (у прикладі нижче поріг `500` IC).

Приклад реального виводу (`min_ic = 500`):

| battle_month | category | side | battles_count | total_units | total_ic_cost |
|---|---|---|---|---|---|
| 1943-08 | armor | enemy | 1 | 71 | 958.5 |
| 1943-08 | armor | friendly | 1 | 63 | 850.5 |
| 1943-07 | armor | enemy | 1 | 148 | 1998 |
| 1943-07 | armor | friendly | 1 | 112 | 1512 |
| 1943-07 | air | enemy | 1 | 31 | 806 |
| 1943-07 | air | friendly | 1 | 27 | 594 |
| 1942-10 | armor | friendly | 1 | 83 | 1120.5 |
| 1941-09 | infantry | enemy | 1 | 1150 | 667 |
| 1941-07 | armor | friendly | 1 | 41 | 553.5 |

## Запит 2. Топ-3 найдорожчих боїв по кожному театру

Бізнес-питання: які битви на кожному військовому театрі коштували найбільше виробничих одиниць IC?

```sql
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
WHERE rank_in_theater <= $1
ORDER BY theater_name ASC, rank_in_theater ASC;
```

Пояснення:
- CTE `battle_ic` об'єднує 6 таблиць (використовуючи `LEFT JOIN` для втрат, щоб бої без втрат техніки не зникали).
- Віконна функція `ROW_NUMBER() OVER (PARTITION BY t.theater_id ORDER BY ...)` нумерує бої всередині кожного театру за спаданням вартості втрат.
- Зовнішній запит відбирає топ-N боїв у кожному театрі.

Приклад реального виводу (`top = 3`):

| theater_name | battle_id | province_name | outcome | friendly_manpower_lost | total_ic_lost | rank_in_theater |
|---|---|---|---|---|---|---|
| Afrika Korps Theater | 6 | El Alamein | retreat | 6300 | 1272.5 | 1 |
| Afrika Korps Theater | 5 | Tobruk | victory | 1450 | 346.6 | 2 |
| Eighth Army Theater | 8 | El Alamein | victory | 120 | 0 | 1 |
| Ostfront Theater | 4 | Kursk | defeat | 9600 | 4910 | 1 |
| Ostfront Theater | 1 | Kyiv | victory | 4200 | 1854.1 | 2 |
| Ostfront Theater | 2 | Smolensk | victory | 5100 | 1102.5 | 3 |
| Southwestern Front | 7 | Kharkiv | victory | 7800 | 2441.4 | 1 |

## Запит 3. Рейтинг ефективності армій

Бізнес-питання: які армії та командири мають найкраще співвідношення втрат ворога до власних втрат і як вони розподіляються за рівнями ефективності?

```sql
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
ORDER BY efficiency_rank ASC, army_name ASC;
```

Пояснення:
- CTE `army_stats` збирає кількість боїв, перемог, сумарні втрати обох сторін і середній бонус повітряної підтримки по кожній армії.
- Зовнішній запит рахує коефіцієнт `kill_loss_ratio`, ранжує армії через `RANK() OVER (...)` і класифікує їх на `Elite`, `Effective` або `Struggling`.

Приклад реального виводу:

| army_name | theater_name | commander_name | battles_fought | victories | total_friendly_mp | total_enemy_mp | kill_loss_ratio | avg_cas_bonus | efficiency_rank | performance_tier |
|---|---|---|---|---|---|---|---|---|---|---|
| British Eighth Army | Eighth Army Theater | Bernard Montgomery | 1 | 1 | 120 | 340 | 2.83 | 0.12 | 1 | Elite |
| 2. Panzerarmee | Ostfront Theater | Heinz Guderian | 1 | 1 | 5100 | 9400 | 1.84 | 0.20 | 2 | Effective |
| 1. Panzerarmee | Ostfront Theater | Erich von Manstein | 2 | 1 | 13800 | 24200 | 1.75 | 0.20 | 3 | Effective |
| Deutsches Afrikakorps | Afrika Korps Theater | Erwin Rommel | 2 | 1 | 7750 | 9000 | 1.16 | 0.05 | 4 | Effective |
| 1st Ukrainian Front | Southwestern Front | Georgy Zhukov | 1 | 1 | 7800 | 8900 | 1.14 | 0.18 | 5 | Effective |
| 6. Armee | Ostfront Theater | Friedrich Paulus | 1 | 0 | 3850 | 2100 | 0.55 | 0.05 | 6 | Struggling |
