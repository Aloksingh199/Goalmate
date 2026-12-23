const express = require('express');
const mongoose = require('mongoose');
const { z } = require('zod');
const Task = require('../models/Task');
const Goal = require('../models/Goal');
const { validateBody, validateObjectId } = require('../middleware/validate');
const { syncGoalProgress } = require('../services/progressService');

const router = express.Router();

const optionalObjectId = z
  .union([z.string().trim().min(1), z.null(), z.literal('')])
  .optional()
  .transform((val) => (!val ? null : val))
  .refine((val) => val === null || mongoose.Types.ObjectId.isValid(val), {
    message: 'Invalid goalId format',
  });

const createTaskSchema = z.object({
  goalId: optionalObjectId,
  title: z.string().trim().min(1, 'Task title is required').max(160),
  description: z.string().trim().max(1000).optional().default(''),
  dueDate: z.coerce.date({ invalid_type_error: 'Valid due date is required' }),
  isCompleted: z.boolean().optional().default(false),
});

const updateTaskSchema = z.object({
  goalId: optionalObjectId,
  title: z.string().trim().min(1).max(160).optional(),
  description: z.string().trim().max(1000).optional(),
  dueDate: z.coerce.date({ invalid_type_error: 'Valid due date is required' }).optional(),
  isCompleted: z.boolean().optional(),
});

async function assertGoalOwnership(userId, goalId) {
  if (!goalId) return null;
  const goal = await Goal.findOne({ _id: goalId, userId }).select('_id title');
  if (!goal) {
    const err = new Error('Referenced goal was not found for this user');
    err.statusCode = 404;
    err.code = 'GOAL_NOT_FOUND';
    throw err;
  }
  return goal;
}

router.get('/', async (req, res, next) => {
  try {
    const filter = { userId: req.user._id };

    if (req.query.goalId && mongoose.Types.ObjectId.isValid(req.query.goalId)) {
      filter.goalId = req.query.goalId;
    }

    if (req.query.isCompleted === 'true') filter.isCompleted = true;
    if (req.query.isCompleted === 'false') filter.isCompleted = false;

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endOfToday = new Date(startOfToday);
    endOfToday.setDate(endOfToday.getDate() + 1);

    if (req.query.due === 'today') {
      filter.dueDate = { $gte: startOfToday, $lt: endOfToday };
    } else if (req.query.due === 'upcoming') {
      filter.dueDate = { $gte: startOfToday };
      filter.isCompleted = false;
    } else if (req.query.due === 'overdue') {
      filter.dueDate = { $lt: startOfToday };
      filter.isCompleted = false;
    }

    const tasks = await Task.find(filter)
      .populate('goalId', 'title category priority')
      .sort({ isCompleted: 1, dueDate: 1, createdAt: -1 })
      .lean();

    res.json({ tasks });
  } catch (err) {
    next(err);
  }
});

router.post('/', validateBody(createTaskSchema), async (req, res, next) => {
  try {
    const data = req.validatedBody;
    await assertGoalOwnership(req.user._id, data.goalId);

    const task = await Task.create({
      userId: req.user._id,
      goalId: data.goalId || null,
      title: data.title,
      description: data.description,
      dueDate: data.dueDate,
      isCompleted: data.isCompleted,
      completedAt: data.isCompleted ? new Date() : null,
    });

    if (task.goalId) {
      await syncGoalProgress(req.user._id, task.goalId);
    }

    const populated = await Task.findById(task._id)
      .populate('goalId', 'title category priority')
      .lean();

    res.status(201).json({ task: populated });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', validateObjectId('id'), validateBody(updateTaskSchema), async (req, res, next) => {
  try {
    const task = await Task.findOne({ _id: req.params.id, userId: req.user._id });
    if (!task) {
      return res.status(404).json({ error: 'Task not found', code: 'TASK_NOT_FOUND' });
    }

    const prevGoalId = task.goalId ? task.goalId.toString() : null;
    const updates = req.validatedBody;

    if (updates.goalId !== undefined) {
      await assertGoalOwnership(req.user._id, updates.goalId);
    }

    if (updates.isCompleted !== undefined && updates.isCompleted !== task.isCompleted) {
      task.completedAt = updates.isCompleted ? new Date() : null;
    }

    Object.assign(task, updates);
    await task.save();

    const newGoalId = task.goalId ? task.goalId.toString() : null;
    if (prevGoalId && prevGoalId !== newGoalId) {
      await syncGoalProgress(req.user._id, prevGoalId);
    }
    if (newGoalId) {
      await syncGoalProgress(req.user._id, newGoalId);
    }

    const populated = await Task.findById(task._id)
      .populate('goalId', 'title category priority')
      .lean();

    res.json({ task: populated });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/toggle', validateObjectId('id'), async (req, res, next) => {
  try {
    const task = await Task.findOne({ _id: req.params.id, userId: req.user._id });
    if (!task) {
      return res.status(404).json({ error: 'Task not found', code: 'TASK_NOT_FOUND' });
    }

    task.isCompleted = !task.isCompleted;
    task.completedAt = task.isCompleted ? new Date() : null;
    await task.save();

    let synced = null;
    if (task.goalId) {
      synced = await syncGoalProgress(req.user._id, task.goalId);
    }

    const populated = await Task.findById(task._id)
      .populate('goalId', 'title category priority')
      .lean();

    res.json({
      task: populated,
      goalProgress: synced ? synced.progress : null,
      goal: synced ? synced.goal : null,
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', validateObjectId('id'), async (req, res, next) => {
  try {
    const task = await Task.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
    if (!task) {
      return res.status(404).json({ error: 'Task not found', code: 'TASK_NOT_FOUND' });
    }

    if (task.goalId) {
      await syncGoalProgress(req.user._id, task.goalId);
    }

    res.json({ message: 'Task deleted successfully', id: task._id });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
