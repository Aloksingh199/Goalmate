const express = require('express');
const Goal = require('../models/Goal');
const Task = require('../models/Task');
const Reminder = require('../models/Reminder');
const { buildAnalyticsSummary } = require('../services/progressService');
const { getDailyQuote } = require('../services/quoteService');

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    const userId = req.user._id;
    const [goals, tasks, reminders, analytics] = await Promise.all([
      Goal.find({ userId }).sort({ createdAt: -1 }).lean(),
      Task.find({ userId })
        .populate('goalId', 'title category priority')
        .sort({ isCompleted: 1, dueDate: 1 })
        .lean(),
      Reminder.find({ userId, isActive: true })
        .sort({ reminderDate: 1, reminderTime: 1 })
        .lean(),
      buildAnalyticsSummary(userId),
    ]);

    res.json({
      user: req.user,
      quote: getDailyQuote(),
      analytics,
      goals,
      tasks,
      reminders,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
