# HoI4 Theater Combat Log Backend

Курсова робота з дисципліни «Бази даних»
Автор: Цуркан Артем, група ІМ-51

## Опис проєкту

Backend-сервіс моделює журнал боїв і втрат військового театру з гри Hearts of Iron IV (Theater Combat Log). Система зберігає дані про країни, фракції, військові театри, армії, командирів, провінції, шаблони дивізій, типи техніки, самі битви та деталізовані втрати спорядження.

Реалізовано транзакційне створення битви з пов'язаними таблицями, оновлення з оптимістичним блокуванням (`version`), м'яке (`deleted_at`) і жорстке (каскадне) видалення, чотири прості SELECT-запити з пагінацією та фільтрацією і три аналітичні SQL-запити з CTE та віконними функціями.

## Технологічний стек

- Node.js 22+ / Express 4
- PostgreSQL 17
- Prisma ORM 6 (`@prisma/client`)
- Вбудований тест-раннер `node:test` + `node:assert/strict`
- Docker та Docker Compose

## Запуск через Docker Compose

1. Клонувати репозиторій та перейти в папку проєкту.
2. Запустити PostgreSQL і додаток:

```bash
docker-compose up -d --build
```

При першому запуску PostgreSQL автоматично виконає скрипти з `migrations/` (`001_initial_schema.sql`, `002_add_indexes.sql`, `003_seed_demo_data.sql`). API буде доступний на `http://localhost:3000`.

Зупинка сервісів:

```bash
docker-compose down
```

## Локальний запуск (без Docker)

1. Скопіювати `.env.example` у `.env` і перевірити параметри підключення до PostgreSQL.
2. Створити бази `hoi4_coursework` і `hoi4_coursework_test` та прогнати три SQL-файли з `migrations/`:

```bash
psql -U postgres -c "CREATE DATABASE hoi4_coursework;"
psql -U postgres -d hoi4_coursework -f migrations/001_initial_schema.sql
psql -U postgres -d hoi4_coursework -f migrations/002_add_indexes.sql
psql -U postgres -d hoi4_coursework -f migrations/003_seed_demo_data.sql
```

3. Встановити залежності, згенерувати Prisma Client і запустити сервер:

```bash
npm install
npm run prisma:generate
npm start
```

## Запуск тестів

Перед запуском інтеграційних тестів має існувати окрема тестова база `hoi4_coursework_test` із застосованими міграціями `001` та `002` (дані автоматично очищаються і засіваються перед кожним тестом).

Запуск усіх тестів (модульні + інтеграційні):

```bash
npm test
```

Запуск окремо модульних або інтеграційних тестів:

```bash
npm run test:unit
npm run test:integration
```

Запуск одного тестового файлу:

```bash
node --test test/integration/battleCrud.test.js
```

## Структура проєкту

```text
hoi4-combat-log-coursework/
├── docker-compose.yml
├── Dockerfile
├── package.json
├── .env.example
├── .gitignore
├── README.md
├── docs/
│   ├── erd.png
│   ├── schema.md
│   └── queries.md
├── migrations/
│   ├── 001_initial_schema.sql
│   ├── 002_add_indexes.sql
│   └── 003_seed_demo_data.sql
├── prisma/
│   └── schema.prisma
├── src/
│   ├── index.js
│   ├── app.js
│   ├── db/prisma.js
│   ├── errors/AppError.js
│   ├── validators/battleValidator.js
│   ├── repositories/
│   │   ├── battleRepository.js
│   │   └── analyticsRepository.js
│   └── services/
│       └── battleService.js
└── test/
    ├── unit/battleValidator.test.js
    └── integration/
        ├── testDbHelper.js
        ├── battleCrud.test.js
        └── queriesAndAnalytics.test.js
```

## Приклади API-запитів

Перевірка стану сервісу:
```bash
curl http://localhost:3000/health
```

Список битв із фільтром і пагінацією:
```bash
curl "http://localhost:3000/api/battles?outcome=victory&limit=5&offset=0"
```

Створення битви з шаблонами і втратами техніки в одній транзакції:
```bash
curl -X POST http://localhost:3000/api/battles \
  -H "Content-Type: application/json" \
  -d '{
    "army_id": 1,
    "province_id": 2,
    "enemy_country_id": 2,
    "started_at": "1943-03-04T05:00:00Z",
    "ended_at": "1943-03-15T20:00:00Z",
    "combat_role": "attacker",
    "outcome": "victory",
    "friendly_divisions_count": 6,
    "enemy_divisions_count": 7,
    "friendly_manpower_lost": 3400,
    "enemy_manpower_lost": 9100,
    "air_support_bonus": 0.22,
    "template_participations": [
      { "template_id": 2, "divisions_engaged": 4, "template_manpower_lost": 2100 }
    ],
    "equipment_losses": [
      { "equipment_id": 4, "side": "friendly", "loss_reason": "combat", "quantity_lost": 31 }
    ]
  }'
```

Оновлення битви з оптимістичним блокуванням (`expected_version`):
```bash
curl -X PATCH http://localhost:3000/api/battles/1 \
  -H "Content-Type: application/json" \
  -d '{ "expected_version": 1, "friendly_manpower_lost": 4500 }'
```

М'яке та жорстке видалення:
```bash
curl -X DELETE http://localhost:3000/api/battles/8
curl -X DELETE "http://localhost:3000/api/battles/8?hard=true"
```

Аналітичні ендпоінти (детальніше у [docs/queries.md](./docs/queries.md)):
```bash
curl "http://localhost:3000/api/analytics/monthly-ic?min_ic=500"
curl "http://localhost:3000/api/analytics/top-battles?top=3"
curl "http://localhost:3000/api/analytics/army-efficiency"
```
