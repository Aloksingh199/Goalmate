const express = require('express');
const { buildAnalyticsSummary } = require('../services/progressService');

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    const analytics = await buildAnalyticsSummary(req.user._id);
    res.json(analytics);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
