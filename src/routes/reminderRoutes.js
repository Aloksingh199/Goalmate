const express = require('express');
const { z } = require('zod');
const Reminder = require('../models/Reminder');
const { validateBody, validateObjectId } = require('../middleware/validate');

const router = express.Router();

const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;

const createReminderSchema = z.object({
  title: z.string().trim().min(1, 'Reminder title is required').max(160),
  message: z.string().trim().min(1, 'Reminder message is required').max(500),
  reminderDate: z.coerce.date({ error: 'Valid reminder date is required' }),
  reminderTime: z.string().trim().regex(timeRegex, 'Time must be in HH:mm 24-hour format'),
  isActive: z.boolean().optional().default(true),
});

const updateReminderSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  message: z.string().trim().min(1).max(500).optional(),
  reminderDate: z.coerce.date({ error: 'Valid reminder date is required' }).optional(),
  reminderTime: z.string().trim().regex(timeRegex, 'Time must be in HH:mm 24-hour format').optional(),
  isActive: z.boolean().optional(),
});

router.get('/', async (req, res, next) => {
  try {
    const filter = { userId: req.user._id };
    if (req.query.activeOnly === 'true') {
      filter.isActive = true;
    }

    const reminders = await Reminder.find(filter)
      .sort({ isActive: -1, reminderDate: 1, reminderTime: 1 })
      .lean();
    res.json({ reminders });
  } catch (err) {
    next(err);
  }
});

router.post('/', validateBody(createReminderSchema), async (req, res, next) => {
  try {
    const reminder = await Reminder.create({
      ...req.validatedBody,
      userId: req.user._id,
    });
    res.status(201).json({ reminder });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', validateObjectId('id'), validateBody(updateReminderSchema), async (req, res, next) => {
  try {
    const reminder = await Reminder.findOneAndUpdate(
      { _id: req.params.id, userId: req.user._id },
      { $set: req.validatedBody },
      { returnDocument: 'after', runValidators: true }
    );
    if (!reminder) {
      return res.status(404).json({ error: 'Reminder not found', code: 'REMINDER_NOT_FOUND' });
    }
    res.json({ reminder });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/toggle', validateObjectId('id'), async (req, res, next) => {
  try {
    const reminder = await Reminder.findOne({ _id: req.params.id, userId: req.user._id });
    if (!reminder) {
      return res.status(404).json({ error: 'Reminder not found', code: 'REMINDER_NOT_FOUND' });
    }
    reminder.isActive = !reminder.isActive;
    await reminder.save();
    res.json({ reminder });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/notified', validateObjectId('id'), async (req, res, next) => {
  try {
    const reminder = await Reminder.findOneAndUpdate(
      { _id: req.params.id, userId: req.user._id },
      { $set: { lastNotifiedAt: new Date() } },
      { returnDocument: 'after' }
    );
    if (!reminder) {
      return res.status(404).json({ error: 'Reminder not found', code: 'REMINDER_NOT_FOUND' });
    }
    res.json({ reminder });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', validateObjectId('id'), async (req, res, next) => {
  try {
    const reminder = await Reminder.findOneAndDelete({
      _id: req.params.id,
      userId: req.user._id,
    });
    if (!reminder) {
      return res.status(404).json({ error: 'Reminder not found', code: 'REMINDER_NOT_FOUND' });
    }
    res.json({ message: 'Reminder deleted successfully', id: reminder._id });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
