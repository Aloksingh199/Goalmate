const mongoose = require('mongoose');

const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP'];

const expenseBudgetSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    month: {
      type: String,
      required: true,
      match: /^\d{4}-(0[1-9]|1[0-2])$/,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    currency: {
      type: String,
      enum: CURRENCIES,
      default: 'INR',
    },
    updatedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    versionKey: false,
  }
);

expenseBudgetSchema.index({ userId: 1, month: 1 }, { unique: true });

module.exports = mongoose.model('ExpenseBudget', expenseBudgetSchema);
module.exports.CURRENCIES = CURRENCIES;
