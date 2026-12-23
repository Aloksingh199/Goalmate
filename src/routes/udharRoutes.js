const express = require('express');
const mongoose = require('mongoose');
const { z } = require('zod');
const Udhar = require('../models/Udhar');
const { UDHAR_TYPES, UDHAR_PAYMENT_METHODS, UDHAR_CURRENCIES } = Udhar;
const { validateBody, validateObjectId } = require('../middleware/validate');

const router = express.Router();

function roundMoney(num) {
  return Math.round((Number(num) || 0) * 100) / 100;
}

function getStartOfTodayUTC() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function enrichUdhar(doc) {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const payments = Array.isArray(obj.payments)
    ? [...obj.payments].sort((a, b) => new Date(b.date) - new Date(a.date))
    : [];

  const paidAmount = roundMoney(payments.reduce((sum, p) => sum + Number(p.amount || 0), 0));
  const amount = roundMoney(obj.amount);
  const remainingAmount = roundMoney(Math.max(0, amount - paidAmount));

  let status = 'pending';
  if (remainingAmount <= 0) {
    status = 'settled';
  } else if (paidAmount > 0) {
    status = 'partial';
  }

  let isOverdue = false;
  let overdueDays = 0;
  if (remainingAmount > 0 && obj.dueDate) {
    const due = new Date(obj.dueDate);
    const dueUTC = new Date(Date.UTC(due.getUTCFullYear(), due.getUTCMonth(), due.getUTCDate()));
    const todayUTC = getStartOfTodayUTC();
    if (dueUTC < todayUTC) {
      isOverdue = true;
      overdueDays = Math.floor((todayUTC - dueUTC) / (1000 * 60 * 60 * 24));
    }
  }

  const paidPercentage = amount > 0 ? Math.min(100, Math.round((paidAmount / amount) * 100)) : 0;

  return {
    ...obj,
    amount,
    payments,
    paidAmount,
    remainingAmount,
    paidPercentage,
    status,
    isOverdue,
    overdueDays,
  };
}

function buildPersonSummary(records) {
  const map = new Map();

  for (const r of records) {
    const key = r.personName.trim().toLowerCase();
    if (!map.has(key)) {
      map.set(key, {
        key,
        personName: r.personName.trim(),
        currency: r.currency || 'INR',
        transactionCount: 0,
        totalLent: 0,
        totalBorrowed: 0,
        totalReceived: 0,
        totalRepaid: 0,
        receivable: 0,
        payable: 0,
        overdueCount: 0,
        pendingCount: 0,
        netBalance: 0,
        transactions: [],
      });
    }
    const entry = map.get(key);
    entry.transactionCount += 1;
    if (r.type === 'lent') {
      entry.totalLent = roundMoney(entry.totalLent + r.amount);
      entry.totalReceived = roundMoney(entry.totalReceived + r.paidAmount);
      entry.receivable = roundMoney(entry.receivable + r.remainingAmount);
    } else {
      entry.totalBorrowed = roundMoney(entry.totalBorrowed + r.amount);
      entry.totalRepaid = roundMoney(entry.totalRepaid + r.paidAmount);
      entry.payable = roundMoney(entry.payable + r.remainingAmount);
    }
    if (r.isOverdue) entry.overdueCount += 1;
    if (r.status !== 'settled') entry.pendingCount += 1;
    entry.netBalance = roundMoney(entry.receivable - entry.payable);
    entry.transactions.push(r);
  }

  return Array.from(map.values()).sort((a, b) => {
    if (b.overdueCount !== a.overdueCount) return b.overdueCount - a.overdueCount;
    const magA = Math.abs(a.netBalance);
    const magB = Math.abs(b.netBalance);
    if (magB !== magA) return magB - magA;
    return a.personName.localeCompare(b.personName);
  });
}

function sortRecords(list) {
  return [...list].sort((a, b) => {
    // 1. Overdue unsettled first
    if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
    // 2. Active (pending/partial) before settled
    const aSettled = a.status === 'settled';
    const bSettled = b.status === 'settled';
    if (aSettled !== bSettled) return aSettled ? 1 : -1;
    // 3. Nearest due date for active items
    if (!aSettled && (a.dueDate || b.dueDate)) {
      if (a.dueDate && !b.dueDate) return -1;
      if (!a.dueDate && b.dueDate) return 1;
      const diff = new Date(a.dueDate) - new Date(b.dueDate);
      if (diff !== 0) return diff;
    }
    // 4. Most recent transaction date
    return new Date(b.date) - new Date(a.date);
  });
}

const optionalDate = z
  .union([z.string().trim(), z.date(), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null || val === '') return null;
    const d = val instanceof Date ? val : new Date(val);
    return Number.isNaN(d.getTime()) ? 'INVALID' : d;
  })
  .refine((val) => val !== 'INVALID', { message: 'Valid due date is required' });

const createUdharSchema = z.object({
  personName: z.string().trim().min(1, 'Person name is required').max(120),
  type: z.enum(UDHAR_TYPES, { error: 'Type must be lent or borrowed' }),
  amount: z.coerce
    .number({ error: 'Valid amount is required' })
    .positive('Amount must be greater than 0')
    .max(100000000, 'Amount is too large'),
  currency: z.enum(UDHAR_CURRENCIES).optional().default('INR'),
  date: z.coerce.date({ error: 'Valid transaction date is required' }),
  dueDate: optionalDate,
  notes: z.string().trim().max(400).optional().default(''),
});

const updateUdharSchema = z.object({
  personName: z.string().trim().min(1, 'Person name is required').max(120).optional(),
  type: z.enum(UDHAR_TYPES).optional(),
  amount: z.coerce
    .number({ error: 'Valid amount is required' })
    .positive('Amount must be greater than 0')
    .max(100000000, 'Amount is too large')
    .optional(),
  currency: z.enum(UDHAR_CURRENCIES).optional(),
  date: z.coerce.date({ error: 'Valid transaction date is required' }).optional(),
  dueDate: optionalDate,
  notes: z.string().trim().max(400).optional(),
});

const addPaymentSchema = z.object({
  amount: z.coerce
    .number({ error: 'Valid payment amount is required' })
    .positive('Payment amount must be greater than 0')
    .max(100000000, 'Payment amount is too large'),
  date: z.coerce.date({ error: 'Valid payment date is required' }).optional(),
  method: z.enum(UDHAR_PAYMENT_METHODS).optional().default('UPI'),
  note: z.string().trim().max(200).optional().default(''),
});

router.get('/', async (req, res, next) => {
  try {
    const rawDocs = await Udhar.find({ userId: req.user._id }).sort({ date: -1 }).lean();
    const allRecords = sortRecords(rawDocs.map(enrichUdhar));

    let totalReceivable = 0;
    let totalPayable = 0;
    let totalReceived = 0;
    let totalRepaid = 0;
    let overdueCount = 0;
    let pendingCount = 0;

    for (const r of allRecords) {
      if (r.type === 'lent') {
        totalReceivable += r.remainingAmount;
        totalReceived += r.paidAmount;
      } else {
        totalPayable += r.remainingAmount;
        totalRepaid += r.paidAmount;
      }
      if (r.isOverdue) overdueCount += 1;
      if (r.status !== 'settled') pendingCount += 1;
    }

    const summary = {
      totalReceivable: roundMoney(totalReceivable),
      totalPayable: roundMoney(totalPayable),
      totalReceived: roundMoney(totalReceived),
      totalRepaid: roundMoney(totalRepaid),
      netBalance: roundMoney(totalReceivable - totalPayable),
      overdueCount,
      pendingCount,
      totalRecords: allRecords.length,
    };

    const people = buildPersonSummary(allRecords);

    // Optional filtering on returned records
    const typeFilter = UDHAR_TYPES.includes(req.query.type) ? req.query.type : '';
    const statusFilter =
      typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : '';
    const personFilter =
      typeof req.query.person === 'string' ? req.query.person.trim().toLowerCase() : '';
    const searchFilter =
      typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    const records = allRecords.filter((r) => {
      if (typeFilter && r.type !== typeFilter) return false;
      if (personFilter && r.personName.trim().toLowerCase() !== personFilter) return false;
      if (statusFilter === 'overdue' && !r.isOverdue) return false;
      if (
        ['pending', 'partial', 'settled'].includes(statusFilter) &&
        r.status !== statusFilter
      ) {
        return false;
      }
      if (searchFilter) {
        const hay = `${r.personName} ${r.notes || ''}`.toLowerCase();
        if (!hay.includes(searchFilter)) return false;
      }
      return true;
    });

    res.json({
      records,
      people,
      summary,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', validateObjectId('id'), async (req, res, next) => {
  try {
    const doc = await Udhar.findOne({ _id: req.params.id, userId: req.user._id }).lean();
    if (!doc) {
      return res.status(404).json({ error: 'Udhar record not found.' });
    }
    res.json({ record: enrichUdhar(doc) });
  } catch (err) {
    next(err);
  }
});

router.post('/', validateBody(createUdharSchema), async (req, res, next) => {
  try {
    const data = req.validatedBody;
    const doc = await Udhar.create({
      userId: req.user._id,
      personName: data.personName,
      type: data.type,
      amount: roundMoney(data.amount),
      currency: data.currency,
      date: data.date,
      dueDate: data.dueDate ?? null,
      notes: data.notes,
      payments: [],
    });
    res.status(201).json({ record: enrichUdhar(doc) });
  } catch (err) {
    next(err);
  }
});

router.put(
  '/:id',
  validateObjectId('id'),
  validateBody(updateUdharSchema),
  async (req, res, next) => {
    try {
      const doc = await Udhar.findOne({ _id: req.params.id, userId: req.user._id });
      if (!doc) {
        return res.status(404).json({ error: 'Udhar record not found.' });
      }

      const updates = req.validatedBody;
      if (updates.amount !== undefined) {
        const newAmount = roundMoney(updates.amount);
        const alreadyPaid = roundMoney(
          doc.payments.reduce((sum, p) => sum + Number(p.amount || 0), 0)
        );
        if (newAmount < alreadyPaid) {
          return res.status(400).json({
            error: `Amount cannot be less than already paid amount (${alreadyPaid}).`,
            code: 'AMOUNT_BELOW_PAID',
          });
        }
        doc.amount = newAmount;
      }

      if (updates.personName !== undefined) doc.personName = updates.personName;
      if (updates.type !== undefined) doc.type = updates.type;
      if (updates.currency !== undefined) doc.currency = updates.currency;
      if (updates.date !== undefined) doc.date = updates.date;
      if (updates.dueDate !== undefined) doc.dueDate = updates.dueDate;
      if (updates.notes !== undefined) doc.notes = updates.notes;
      doc.updatedAt = new Date();

      await doc.save();
      res.json({ record: enrichUdhar(doc) });
    } catch (err) {
      next(err);
    }
  }
);

router.delete('/:id', validateObjectId('id'), async (req, res, next) => {
  try {
    const doc = await Udhar.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
    if (!doc) {
      return res.status(404).json({ error: 'Udhar record not found.' });
    }
    res.json({ message: 'Udhar record deleted.' });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/:id/payments',
  validateObjectId('id'),
  validateBody(addPaymentSchema),
  async (req, res, next) => {
    try {
      const doc = await Udhar.findOne({ _id: req.params.id, userId: req.user._id });
      if (!doc) {
        return res.status(404).json({ error: 'Udhar record not found.' });
      }

      const paidSoFar = roundMoney(
        doc.payments.reduce((sum, p) => sum + Number(p.amount || 0), 0)
      );
      const remaining = roundMoney(Math.max(0, doc.amount - paidSoFar));

      if (remaining <= 0) {
        return res.status(400).json({
          error: 'This transaction is already fully settled.',
          code: 'ALREADY_SETTLED',
        });
      }

      const payAmount = roundMoney(req.validatedBody.amount);
      if (payAmount > remaining) {
        return res.status(400).json({
          error: `Payment exceeds remaining balance (${remaining}).`,
          code: 'EXCEEDS_BALANCE',
        });
      }

      doc.payments.push({
        amount: payAmount,
        date: req.validatedBody.date || new Date(),
        method: req.validatedBody.method,
        note: req.validatedBody.note,
      });
      doc.updatedAt = new Date();
      await doc.save();

      res.status(201).json({ record: enrichUdhar(doc) });
    } catch (err) {
      next(err);
    }
  }
);

router.delete('/:id/payments/:paymentId', validateObjectId('id'), async (req, res, next) => {
  try {
    const { paymentId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(paymentId)) {
      return res.status(400).json({ error: 'Invalid paymentId format', code: 'INVALID_ID' });
    }

    const doc = await Udhar.findOne({ _id: req.params.id, userId: req.user._id });
    if (!doc) {
      return res.status(404).json({ error: 'Udhar record not found.' });
    }

    const payment = doc.payments.id(paymentId);
    if (!payment) {
      return res.status(404).json({ error: 'Payment entry not found.' });
    }

    payment.deleteOne();
    doc.updatedAt = new Date();
    await doc.save();

    res.json({ record: enrichUdhar(doc) });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
