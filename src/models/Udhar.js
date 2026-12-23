const mongoose = require('mongoose');

const UDHAR_TYPES = ['lent', 'borrowed'];
const UDHAR_PAYMENT_METHODS = ['UPI', 'Cash', 'Card', 'Bank Transfer', 'Other'];
const UDHAR_CURRENCIES = ['INR', 'USD', 'EUR', 'GBP'];

const paymentEntrySchema = new mongoose.Schema(
  {
    amount: {
      type: Number,
      required: true,
      min: 0.01,
    },
    date: {
      type: Date,
      required: true,
      default: Date.now,
    },
    method: {
      type: String,
      enum: UDHAR_PAYMENT_METHODS,
      default: 'UPI',
    },
    note: {
      type: String,
      default: '',
      trim: true,
      maxlength: 200,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    _id: true,
  }
);

const udharSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    personName: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 120,
      index: true,
    },
    type: {
      type: String,
      enum: UDHAR_TYPES,
      required: true,
      index: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0.01,
    },
    currency: {
      type: String,
      enum: UDHAR_CURRENCIES,
      default: 'INR',
    },
    date: {
      type: Date,
      required: true,
      index: true,
    },
    dueDate: {
      type: Date,
      default: null,
    },
    notes: {
      type: String,
      default: '',
      trim: true,
      maxlength: 400,
    },
    payments: {
      type: [paymentEntrySchema],
      default: [],
    },
    createdAt: {
      type: Date,
      default: Date.now,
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

udharSchema.index({ userId: 1, type: 1, dueDate: 1 });
udharSchema.index({ userId: 1, date: -1 });

module.exports = mongoose.model('Udhar', udharSchema);
module.exports.UDHAR_TYPES = UDHAR_TYPES;
module.exports.UDHAR_PAYMENT_METHODS = UDHAR_PAYMENT_METHODS;
module.exports.UDHAR_CURRENCIES = UDHAR_CURRENCIES;
