# Документація схеми бази даних

## 1. ER-діаграма

Схема побудована в третій нормальній формі (3НФ) і налічує 12 пов'язаних таблиць (10 основних та 2 асоціативні для зв'язків багато-до-багатьох).

![ER-діаграма](./erd.png)

## 2. Опис таблиць

### `factions`
Довідник військових альянсів (`Axis`, `Allies`, `Comintern`).

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| `faction_id` | SERIAL | PRIMARY KEY | Ідентифікатор альянсу |
| `name` | VARCHAR(100) | UNIQUE, NOT NULL | Назва альянсу |

### `countries`
Держави, які володіють театрами, генералами, шаблонами або виступають супротивником у битвах.

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| `country_id` | SERIAL | PRIMARY KEY | Ідентифікатор країни |
| `country_tag` | VARCHAR(3) | UNIQUE, NOT NULL, CHECK | Трилітерний тег у верхньому регістрі (`GER`, `SOV`) |
| `name` | VARCHAR(100) | UNIQUE, NOT NULL | Назва країни |
| `ideology` | VARCHAR(30) | NOT NULL, CHECK | Ідеологія (`democratic`, `fascism`, `communism`, `non_aligned`) |
| `faction_id` | INTEGER | FK -> `factions(faction_id)` | Посилання на альянс (`ON DELETE SET NULL`) |

### `theaters`
Військові театри країн, для яких ведеться Combat Log.

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| `theater_id` | SERIAL | PRIMARY KEY | Ідентифікатор театру |
| `country_id` | INTEGER | FK -> `countries(country_id)`, NOT NULL | Країна-власник |
| `name` | VARCHAR(100) | NOT NULL, UNIQUE з `country_id` | Назва театру |
| `priority_level` | VARCHAR(20) | DEFAULT 'medium', CHECK | Пріоритет постачання (`low`, `medium`, `high`) |

### `commanders`
Генерали, яких можна призначати на армії.

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| `commander_id` | SERIAL | PRIMARY KEY | Ідентифікатор командира |
| `country_id` | INTEGER | FK -> `countries(country_id)`, NOT NULL | Країна |
| `full_name` | VARCHAR(100) | UNIQUE, NOT NULL | Ім'я генерала |
| `skill_level` | INTEGER | NOT NULL, CHECK (1..9) | Рівень навички |

### `armies`
Армії у складі театрів.

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| `army_id` | SERIAL | PRIMARY KEY | Ідентифікатор армії |
| `theater_id` | INTEGER | FK -> `theaters(theater_id)`, NOT NULL | Театр |
| `commander_id` | INTEGER | FK -> `commanders(commander_id)` | Призначений генерал (`ON DELETE SET NULL`) |
| `name` | VARCHAR(100) | NOT NULL | Назва армії |

### `strategic_regions`
Стратегічні регіони карти з кліматичною зоною (винесено з `provinces` для дотримання 3НФ).

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| `region_id` | SERIAL | PRIMARY KEY | Ідентифікатор регіону |
| `name` | VARCHAR(100) | UNIQUE, NOT NULL | Назва регіону |
| `climate` | VARCHAR(30) | NOT NULL, CHECK | Клімат (`temperate`, `arctic`, `arid`, `tropical`) |

### `provinces`
Провінції, у яких відбуваються бої.

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| `province_id` | SERIAL | PRIMARY KEY | Ідентифікатор провінції |
| `region_id` | INTEGER | FK -> `strategic_regions(region_id)`, NOT NULL | Стратегічний регіон |
| `name` | VARCHAR(100) | NOT NULL | Назва провінції |
| `terrain_type` | VARCHAR(30) | NOT NULL, CHECK | Тип місцевості (`plains`, `forest`, `hills`, `mountains`, `urban`, `marsh`, `desert`) |

### `division_templates`
Шаблони дивізій країн.

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| `template_id` | SERIAL | PRIMARY KEY | Ідентифікатор шаблону |
| `country_id` | INTEGER | FK -> `countries(country_id)`, NOT NULL | Країна |
| `name` | VARCHAR(100) | NOT NULL, UNIQUE з `country_id` | Назва шаблону |
| `role_category` | VARCHAR(30) | NOT NULL, CHECK | Тип (`infantry`, `armor`, `motorized`, `mountaineer`, `paratrooper`) |
| `combat_width` | INTEGER | NOT NULL, CHECK (1..60) | Ширина фронту |
| `manpower_size` | INTEGER | NOT NULL, CHECK (> 0) | Штатна чисельність |

### `equipment_types`
Каталог наземного спорядження та авіації.

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| `equipment_id` | SERIAL | PRIMARY KEY | Ідентифікатор техніки |
| `name` | VARCHAR(100) | UNIQUE, NOT NULL | Назва моделі |
| `category` | VARCHAR(30) | NOT NULL, CHECK | Категорія (`infantry`, `artillery`, `armor`, `motorized`, `support`, `air`) |
| `production_cost_ic` | NUMERIC(8,2) | NOT NULL, CHECK (> 0) | Вартість в одиницях IC |
| `reliability` | NUMERIC(3,2) | DEFAULT 0.80, CHECK (0..1) | Надійність |
| `is_obsolete` | BOOLEAN | DEFAULT FALSE | Ознака застарілої моделі |

### `battles`
Головний запис журналу боїв із підтримкою оптимістичного блокування та м'якого видалення.

| Стовпець | Тип | Обмеження | Опис |
|---|---|---|---|
| `battle_id` | SERIAL | PRIMARY KEY | Ідентифікатор битви |
| `army_id` | INTEGER | FK -> `armies(army_id)`, NOT NULL | Наша армія |
| `province_id` | INTEGER | FK -> `provinces(province_id)`, NOT NULL | Провінція бою |
| `enemy_country_id` | INTEGER | FK -> `countries(country_id)`, NOT NULL | Країна-супротивник |
| `started_at` | TIMESTAMP | NOT NULL | Початок бою |
| `ended_at` | TIMESTAMP | NOT NULL, CHECK (`>= started_at`) | Завершення бою |
| `combat_role` | VARCHAR(20) | NOT NULL, CHECK | `attacker` або `defender` |
| `outcome` | VARCHAR(20) | NOT NULL, CHECK | `victory`, `defeat`, `retreat` |
| `friendly_divisions_count` | INTEGER | NOT NULL, CHECK (`>= 1`) | Кількість наших дивізій |
| `enemy_divisions_count` | INTEGER | NOT NULL, CHECK (`>= 1`) | Кількість ворожих дивізій |
| `friendly_manpower_lost` | INTEGER | DEFAULT 0, CHECK (`>= 0`) | Втрати наших людей |
| `enemy_manpower_lost` | INTEGER | DEFAULT 0, CHECK (`>= 0`) | Втрати ворога |
| `air_support_bonus` | NUMERIC(4,2) | DEFAULT 0.00, CHECK (`0..0.50`) | Бонус CAS |
| `version` | INTEGER | DEFAULT 1, CHECK (`>= 1`) | Лічильник версії для оптимістичного блокування |
| `updated_at` | TIMESTAMP | DEFAULT NOW() | Час останнього оновлення |
| `deleted_at` | TIMESTAMP | NULL | Мітка м'якого видалення |

### `battle_template_participation`
Асоціативна таблиця M:N між `battles` і `division_templates`. Складений первинний ключ `(battle_id, template_id)`. `battle_id` має `ON DELETE CASCADE`, `template_id` має `ON DELETE RESTRICT`.

### `battle_equipment_losses`
Асоціативна таблиця M:N між `battles` і `equipment_types`. Унікальний ключ `(battle_id, equipment_id, side, loss_reason)` захищає від дублів. `battle_id` має `ON DELETE CASCADE`, `equipment_id` має `ON DELETE RESTRICT`.

## 3. Стратегія індексування

У `migrations/002_add_indexes.sql` створено 5 індексів:
- `idx_battles_army_started_at` (частковий індекс `WHERE deleted_at IS NULL` по `(army_id, started_at DESC)`): прискорює фільтрацію стрічки журналу по армії й датах.
- `idx_battles_province_outcome` (частковий індекс `WHERE deleted_at IS NULL` по `(province_id, outcome)`): прискорює аналітику боїв за провінціями та місцевістю.
- `idx_losses_equipment_side_reason` по `(equipment_id, side, loss_reason)`: прискорює групування вкладки Equipment.
- `idx_losses_battle_id` по `(battle_id)`: прискорює підвантаження втрат конкретної битви і каскадне видалення.
- `idx_btp_template_id` по `(template_id)`: прискорює підрахунок статистики по шаблонах дивізій.

## 4. Рішення щодо дизайну

- Нормалізація до 3НФ: альянси, командири й стратегічні регіони винесені в окремі таблиці, тому кожен факт зберігається один раз.
- Оптимістичне блокування: стовпець `battles.version` перевіряється у `WHERE battle_id = ? AND version = ?` під час `UPDATE`. Це легше за песимістичний `SELECT FOR UPDATE` і не тримає блокування рядків під час HTTP-запиту.
- Soft delete vs Hard delete: звичайне видалення виставляє `deleted_at` (зберігає історію для аудиту, прибирає з активних вибірок і аналітики), а `hard=true` виконує фізичне видалення з каскадним очищенням дочірніх таблиць.
