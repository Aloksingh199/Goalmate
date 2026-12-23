const express = require('express');
const { z } = require('zod');
const Goal = require('../models/Goal');
const Task = require('../models/Task');
const Progress = require('../models/Progress');
const { GOAL_CATEGORIES, GOAL_PRIORITIES, GOAL_STATUSES } = Goal;
const { validateBody, validateObjectId } = require('../middleware/validate');
const { syncManualGoalProgress } = require('../services/progressService');

const router = express.Router();

const createGoalSchema = z.object({
  title: z.string().trim().min(1, 'Goal title is required').max(160),
  description: z.string().trim().max(1500).optional().default(''),
  category: z.enum(GOAL_CATEGORIES).optional().default('Personal'),
  priority: z.enum(GOAL_PRIORITIES).optional().default('medium'),
  deadline: z.coerce.date({ invalid_type_error: 'Valid deadline date is required' }),
  progress: z.number().min(0).max(100).optional().default(0),
  status: z.enum(GOAL_STATUSES).optional().default('not_started'),
});

const updateGoalSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  description: z.string().trim().max(1500).optional(),
  category: z.enum(GOAL_CATEGORIES).optional(),
  priority: z.enum(GOAL_PRIORITIES).optional(),
  deadline: z.coerce.date({ invalid_type_error: 'Valid deadline date is required' }).optional(),
  progress: z.number().min(0).max(100).optional(),
  status: z.enum(GOAL_STATUSES).optional(),
});

router.get('/', async (req, res, next) => {
  try {
    const filter = { userId: req.user._id };
    if (req.query.status && GOAL_STATUSES.includes(req.query.status)) {
      filter.status = req.query.status;
    }
    if (req.query.category && GOAL_CATEGORIES.includes(req.query.category)) {
      filter.category = req.query.category;
    }
    if (req.query.priority && GOAL_PRIORITIES.includes(req.query.priority)) {
      filter.priority = req.query.priority;
    }
    if (req.query.search && typeof req.query.search === 'string') {
      const escaped = req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (escaped) {
        filter.$or = [
          { title: { $regex: escaped, $options: 'i' } },
          { description: { $regex: escaped, $options: 'i' } },
        ];
      }
    }

    const goals = await Goal.find(filter).sort({ createdAt: -1 }).lean();
    res.json({ goals });
  } catch (err) {
    next(err);
  }
});

router.post('/', validateBody(createGoalSchema), async (req, res, next) => {
  try {
    const payload = { ...req.validatedBody, userId: req.user._id };
    if (payload.progress === 100) {
      payload.status = 'completed';
    } else if (payload.progress > 0 && payload.status === 'not_started') {
      payload.status = 'in_progress';
    }

    const goal = await Goal.create(payload);
    await syncManualGoalProgress(req.user._id, goal);
    res.status(201).json({ goal });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', validateObjectId('id'), async (req, res, next) => {
  try {
    const goal = await Goal.findOne({ _id: req.params.id, userId: req.user._id }).lean();
    if (!goal) {
      return res.status(404).json({ error: 'Goal not found', code: 'GOAL_NOT_FOUND' });
    }
    const [tasks, progress] = await Promise.all([
      Task.find({ userId: req.user._id, goalId: goal._id }).sort({ dueDate: 1 }).lean(),
      Progress.findOne({ userId: req.user._id, goalId: goal._id }).lean(),
    ]);
    res.json({ goal, tasks, progress });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', validateObjectId('id'), validateBody(updateGoalSchema), async (req, res, next) => {
  try {
    const existing = await Goal.findOne({ _id: req.params.id, userId: req.user._id });
    if (!existing) {
      return res.status(404).json({ error: 'Goal not found', code: 'GOAL_NOT_FOUND' });
    }

    const updates = { ...req.validatedBody };
    if (updates.status === 'completed' && updates.progress === undefined) {
      updates.progress = 100;
    } else if (updates.progress === 100 && updates.status === undefined) {
      updates.status = 'completed';
    }

    Object.assign(existing, updates);
    await existing.save();
    await syncManualGoalProgress(req.user._id, existing);

    res.json({ goal: existing });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', validateObjectId('id'), async (req, res, next) => {
  try {
    const goal = await Goal.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
    if (!goal) {
      return res.status(404).json({ error: 'Goal not found', code: 'GOAL_NOT_FOUND' });
    }

    const keepTasks = req.query.keepTasks === 'true';
    await Promise.all([
      Progress.deleteMany({ userId: req.user._id, goalId: goal._id }),
      keepTasks
        ? Task.updateMany({ userId: req.user._id, goalId: goal._id }, { $set: { goalId: null } })
        : Task.deleteMany({ userId: req.user._id, goalId: goal._id }),
    ]);

    res.json({ message: 'Goal deleted successfully', id: goal._id });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
