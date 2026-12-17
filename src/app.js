const express = require('express');
const { AppError } = require('./errors/AppError');

function createApp(battleService) {
  const app = express();
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/api/battles', async (req, res, next) => {
    try {
      const data = await battleService.listBattles({
        armyId: req.query.army_id ? Number(req.query.army_id) : undefined,
        outcome: req.query.outcome || undefined,
        limit: req.query.limit ? Number(req.query.limit) : 10,
        offset: req.query.offset ? Number(req.query.offset) : 0,
      });
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/battles/:id', async (req, res, next) => {
    try {
      const data = await battleService.getBattle(Number(req.params.id));
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/battles', async (req, res, next) => {
    try {
      const created = await battleService.createBattle(req.body);
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/battles/:id', async (req, res, next) => {
    try {
      const updated = await battleService.updateBattle(Number(req.params.id), req.body);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/battles/:id', async (req, res, next) => {
    try {
      const hard = req.query.hard === 'true';
      const result = hard
        ? await battleService.hardDeleteBattle(Number(req.params.id))
        : await battleService.softDeleteBattle(Number(req.params.id));
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/provinces', async (req, res, next) => {
    try {
      const data = await battleService.searchProvinces({
        query: req.query.q || '',
        terrainType: req.query.terrain || undefined,
      });
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/equipment', async (req, res, next) => {
    try {
      const data = await battleService.listEquipment({
        category: req.query.category || undefined,
        includeObsolete: req.query.include_obsolete === 'true',
      });
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/countries/:tag/templates', async (req, res, next) => {
    try {
      const data = await battleService.listTemplatesByCountry(req.params.tag);
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/analytics/monthly-ic', async (req, res, next) => {
    try {
      const minIc = req.query.min_ic ? Number(req.query.min_ic) : 100;
      const data = await battleService.getMonthlyIcLossByCategory(minIc);
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/analytics/top-battles', async (req, res, next) => {
    try {
      const topN = req.query.top ? Number(req.query.top) : 3;
      const data = await battleService.getTopCostlyBattlesPerTheater(topN);
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/analytics/army-efficiency', async (_req, res, next) => {
    try {
      const data = await battleService.getArmyEfficiencyRanking();
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  app.use((err, _req, res, _next) => {
    if (err instanceof AppError) {
      return res.status(err.statusCode).json({ error: err.code, message: err.message });
    }
    return res.status(500).json({ error: 'INTERNAL_ERROR', message: err.message });
  });

  return app;
}

module.exports = { createApp };
