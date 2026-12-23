const express = require('express');
const { z } = require('zod');
const Expense = require('../models/Expense');
const ExpenseBudget = require('../models/ExpenseBudget');
const { EXPENSE_CATEGORIES, PAYMENT_METHODS } = Expense;
const { CURRENCIES } = ExpenseBudget;
const { validateBody, validateObjectId } = require('../middleware/validate');

const router = express.Router();

const monthRegex = /^\d{4}-(0[1-9]|1[0-2])$/;

function getCurrentMonthKey() {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
}

function getMonthBounds(monthKey) {
  const [year, month] = monthKey.split('-').map(Number);
  const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0));
  return { year, month, start, end };
}

function roundMoney(num) {
  return Math.round((Number(num) || 0) * 100) / 100;
}

const createExpenseSchema = z.object({
  title: z.string().trim().min(1, 'Expense title is required').max(120),
  amount: z.coerce
    .number({ error: 'Valid amount is required' })
    .positive('Amount must be greater than 0')
    .max(100000000, 'Amount is too large'),
  category: z.enum(EXPENSE_CATEGORIES).optional().default('Food'),
  paymentMethod: z.enum(PAYMENT_METHODS).optional().default('UPI'),
  date: z.coerce.date({ error: 'Valid expense date is required' }),
  notes: z.string().trim().max(300).optional().default(''),
});

const updateExpenseSchema = z.object({
  title: z.string().trim().min(1, 'Expense title is required').max(120).optional(),
  amount: z.coerce
    .number({ error: 'Valid amount is required' })
    .positive('Amount must be greater than 0')
    .max(100000000, 'Amount is too large')
    .optional(),
  category: z.enum(EXPENSE_CATEGORIES).optional(),
  paymentMethod: z.enum(PAYMENT_METHODS).optional(),
  date: z.coerce.date({ error: 'Valid expense date is required' }).optional(),
  notes: z.string().trim().max(300).optional(),
});

const budgetSchema = z.object({
  month: z.string().trim().regex(monthRegex, 'Month must be in YYYY-MM format'),
  amount: z.coerce
    .number({ error: 'Valid budget amount is required' })
    .min(0, 'Budget cannot be negative')
    .max(100000000, 'Budget is too large'),
  currency: z.enum(CURRENCIES).optional().default('INR'),
});

router.get('/', async (req, res, next) => {
  try {
    const requestedMonth =
      typeof req.query.month === 'string' && monthRegex.test(req.query.month.trim())
        ? req.query.month.trim()
        : getCurrentMonthKey();

    const { year, month, start, end } = getMonthBounds(requestedMonth);
    const trendStart = new Date(Date.UTC(year, month - 6, 1, 0, 0, 0, 0));

    const [monthExpensesAll, trendExpenses, budgetDoc, latestBudget] = await Promise.all([
      Expense.find({
        userId: req.user._id,
        date: { $gte: start, $lt: end },
      })
        .sort({ date: -1, createdAt: -1 })
        .lean(),
      Expense.find({
        userId: req.user._id,
        date: { $gte: trendStart, $lt: end },
      })
        .select('amount date')
        .lean(),
      ExpenseBudget.findOne({ userId: req.user._id, month: requestedMonth }).lean(),
      ExpenseBudget.findOne({ userId: req.user._id }).sort({ month: -1 }).lean(),
    ]);

    // Summary & category breakdown always reflect the full selected month
    const totalSpent = roundMoney(monthExpensesAll.reduce((sum, e) => sum + e.amount, 0));
    const categoryMap = new Map();
    for (const exp of monthExpensesAll) {
      categoryMap.set(exp.category, (categoryMap.get(exp.category) || 0) + exp.amount);
    }

    const categoryBreakdown = Array.from(categoryMap.entries())
      .map(([category, total]) => ({
        category,
        total: roundMoney(total),
        percentage: totalSpent > 0 ? Math.round((total / totalSpent) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total);

    const budget = budgetDoc ? roundMoney(budgetDoc.amount) : 0;
    const currency = budgetDoc?.currency || latestBudget?.currency || 'INR';
    const remaining = budget > 0 ? roundMoney(budget - totalSpent) : 0;
    const usedPercentage = budget > 0 ? Math.round((totalSpent / budget) * 100) : 0;

    // 6-month trend ending at selected month
    const monthBuckets = [];
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(Date.UTC(year, month - 1 - i, 1));
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
      monthBuckets.push({ key, label, total: 0 });
    }
    const bucketMap = new Map(monthBuckets.map((b) => [b.key, b]));
    for (const exp of trendExpenses) {
      const d = new Date(exp.date);
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      if (bucketMap.has(key)) {
        bucketMap.get(key).total = roundMoney(bucketMap.get(key).total + exp.amount);
      }
    }

    // Apply optional UI filters (category / search) to the returned list
    const categoryFilter =
      typeof req.query.category === 'string' && EXPENSE_CATEGORIES.includes(req.query.category)
        ? req.query.category
        : '';
    const searchFilter =
      typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    const filteredExpenses = monthExpensesAll.filter((exp) => {
      if (categoryFilter && exp.category !== categoryFilter) return false;
      if (searchFilter) {
        const hay = `${exp.title} ${exp.notes || ''} ${exp.category} ${exp.paymentMethod}`.toLowerCase();
        if (!hay.includes(searchFilter)) return false;
      }
      return true;
    });

    res.json({
      month: requestedMonth,
      expenses: filteredExpenses,
      summary: {
        totalSpent,
        count: monthExpensesAll.length,
        avgExpense:
          monthExpensesAll.length > 0 ? roundMoney(totalSpent / monthExpensesAll.length) : 0,
        topCategory: categoryBreakdown[0] || null,
        budget,
        currency,
        remaining,
        usedPercentage,
      },
      categoryBreakdown,
      monthlyTrend: {
        labels: monthBuckets.map((b) => b.label),
        keys: monthBuckets.map((b) => b.key),
        totals: monthBuckets.map((b) => b.total),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.put('/budget', validateBody(budgetSchema), async (req, res, next) => {
  try {
    const { month, amount, currency } = req.validatedBody;
    const budgetDoc = await ExpenseBudget.findOneAndUpdate(
      { userId: req.user._id, month },
      {
        $set: {
          amount: roundMoney(amount),
          currency,
          updatedAt: new Date(),
        },
      },
      { upsert: true, returnDocument: 'after', runValidators: true }
    );
    res.json({ budget: budgetDoc });
  } catch (err) {
    next(err);
  }
});

router.post('/', validateBody(createExpenseSchema), async (req, res, next) => {
  try {
    const data = req.validatedBody;
    const expense = await Expense.create({
      userId: req.user._id,
      title: data.title,
      amount: roundMoney(data.amount),
      category: data.category,
      paymentMethod: data.paymentMethod,
      date: data.date,
      notes: data.notes,
    });
    res.status(201).json({ expense });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', validateObjectId('id'), validateBody(updateExpenseSchema), async (req, res, next) => {
  try {
    const updates = { ...req.validatedBody };
    if (updates.amount !== undefined) {
      updates.amount = roundMoney(updates.amount);
    }
    const expense = await Expense.findOneAndUpdate(
      { _id: req.params.id, userId: req.user._id },
      { $set: updates },
      { returnDocument: 'after', runValidators: true }
    );
    if (!expense) {
      return res.status(404).json({ error: 'Expense not found.' });
    }
    res.json({ expense });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', validateObjectId('id'), async (req, res, next) => {
  try {
    const expense = await Expense.findOneAndDelete({
      _id: req.params.id,
      userId: req.user._id,
    });
    if (!expense) {
      return res.status(404).json({ error: 'Expense not found.' });
    }
    res.json({ message: 'Expense deleted.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
