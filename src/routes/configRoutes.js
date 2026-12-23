const express = require('express');
const { getEnv } = require('../config/env');
const { getDBStatus } = require('../config/db');

const router = express.Router();

router.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'GoalMate API',
    db: getDBStatus(),
    timestamp: new Date().toISOString(),
  });
});

router.get('/public-config', (req, res) => {
  const { groqApiKey } = getEnv();
  const hasRealGroqKey = Boolean(groqApiKey && groqApiKey !== 'your_groq_api_key_here');
  res.json({
    authEnabled: true,
    authMode: 'username_password',
    groqConfigured: hasRealGroqKey,
  });
});

module.exports = router;
