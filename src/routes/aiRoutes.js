const express = require('express');
const { z } = require('zod');
const ChatHistory = require('../models/ChatHistory');
const { validateBody } = require('../middleware/validate');
const { generateMotivationalReply } = require('../services/groqService');
const { getDailyQuote, getRandomQuote } = require('../services/quoteService');

const router = express.Router();

const motivateSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, 'Please enter a message for GoalMate AI')
    .max(2000),
});

router.get('/quote', (req, res) => {
  const quote =
    req.query.refresh === 'true'
      ? getRandomQuote(typeof req.query.current === 'string' ? req.query.current : '')
      : getDailyQuote();
  res.json({ quote });
});

router.get('/history', async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 100);
    const history = await ChatHistory.find({ userId: req.user._id })
      .sort({ timestamp: -1 })
      .limit(limit)
      .lean();
    res.json({ history: history.reverse() });
  } catch (err) {
    next(err);
  }
});

router.delete('/history', async (req, res, next) => {
  try {
    await ChatHistory.deleteMany({ userId: req.user._id });
    res.json({ message: 'Chat history cleared.' });
  } catch (err) {
    next(err);
  }
});

router.post('/motivate', validateBody(motivateSchema), async (req, res, next) => {
  try {
    const result = await generateMotivationalReply({
      user: req.user,
      message: req.validatedBody.message,
      aiClientOverride: req.app.locals.aiClientOverride,
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
