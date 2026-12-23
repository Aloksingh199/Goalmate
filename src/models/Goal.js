const mongoose = require('mongoose');

const GOAL_CATEGORIES = [
  'Career',
  'Health',
  'Education',
  'Finance',
  'Personal',
  'Fitness',
  'Creative',
  'Other',
];

const GOAL_PRIORITIES = ['low', 'medium', 'high'];
const GOAL_STATUSES = ['not_started', 'in_progress', 'completed', 'paused'];

const goalSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 160,
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: 1500,
    },
    category: {
      type: String,
      enum: GOAL_CATEGORIES,
      default: 'Personal',
    },
    priority: {
      type: String,
      enum: GOAL_PRIORITIES,
      default: 'medium',
    },
    deadline: {
      type: Date,
      required: true,
    },
    progress: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    status: {
      type: String,
      enum: GOAL_STATUSES,
      default: 'not_started',
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    versionKey: false,
  }
);

goalSchema.index({ userId: 1, status: 1, deadline: 1 });
goalSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('Goal', goalSchema);
module.exports.GOAL_CATEGORIES = GOAL_CATEGORIES;
module.exports.GOAL_PRIORITIES = GOAL_PRIORITIES;
module.exports.GOAL_STATUSES = GOAL_STATUSES;
