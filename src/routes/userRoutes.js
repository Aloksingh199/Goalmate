const express = require('express');
const { z } = require('zod');
const User = require('../models/User');
const Session = require('../models/Session');
const Goal = require('../models/Goal');
const Task = require('../models/Task');
const Reminder = require('../models/Reminder');
const Progress = require('../models/Progress');
const ChatHistory = require('../models/ChatHistory');
const Expense = require('../models/Expense');
const ExpenseBudget = require('../models/ExpenseBudget');
const Udhar = require('../models/Udhar');
const { validateBody } = require('../middleware/validate');
const { clearSessionCookie } = require('../utils/auth');

const router = express.Router();

const updateProfileSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120).optional(),
  profileImage: z
    .string()
    .trim()
    .max(2048)
    .refine(
      (val) =>
        val === '' ||
        val.startsWith('https://') ||
        val.startsWith('http://') ||
        val.startsWith('data:image/'),
      'Profile image must be a valid HTTP(S) URL or data image'
    )
    .optional(),
  bio: z.string().trim().max(300).optional(),
});

router.get('/me', (req, res) => {
  res.json({ user: req.user });
});

router.put('/me', validateBody(updateProfileSchema), async (req, res, next) => {
  try {
    const updates = req.validatedBody;
    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $set: updates },
      { returnDocument: 'after', runValidators: true }
    );
    res.json({ user });
  } catch (err) {
    next(err);
  }
});

router.delete('/me', async (req, res, next) => {
  try {
    const userId = req.user._id;
    await Promise.all([
      Goal.deleteMany({ userId }),
      Task.deleteMany({ userId }),
      Reminder.deleteMany({ userId }),
      Progress.deleteMany({ userId }),
      ChatHistory.deleteMany({ userId }),
      Expense.deleteMany({ userId }),
      ExpenseBudget.deleteMany({ userId }),
      Udhar.deleteMany({ userId }),
      Session.deleteMany({ userId }),
      User.deleteOne({ _id: userId }),
    ]);
    clearSessionCookie(res, req);
    res.json({ message: 'Account and all associated data deleted.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
