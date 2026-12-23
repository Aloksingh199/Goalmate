const Goal = require('../models/Goal');
const Task = require('../models/Task');
const Progress = require('../models/Progress');

/**
 * Recalculates task completion metrics for a specific goal, updates the
 * Progress collection, and syncs the Goal's progress & status fields.
 */
async function syncGoalProgress(userId, goalId) {
  if (!goalId) return null;

  const goal = await Goal.findOne({ _id: goalId, userId });
  if (!goal) return null;

  const tasks = await Task.find({ userId, goalId }).select('isCompleted').lean();
  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.isCompleted).length;

  let completionPercentage = goal.progress;
  if (totalTasks > 0) {
    completionPercentage = Math.round((completedTasks / totalTasks) * 100);
    goal.progress = completionPercentage;
    if (completionPercentage === 100) {
      goal.status = 'completed';
    } else if (completionPercentage > 0 && goal.status === 'not_started') {
      goal.status = 'in_progress';
    } else if (completionPercentage < 100 && goal.status === 'completed') {
      goal.status = 'in_progress';
    }
    await goal.save();
  }

  const progressDoc = await Progress.findOneAndUpdate(
    { userId, goalId },
    {
      $set: {
        completedTasks,
        totalTasks,
        completionPercentage,
        updatedAt: new Date(),
      },
    },
    { upsert: true, returnDocument: 'after' }
  );

  return { goal, progress: progressDoc };
}

/**
 * Ensures a Progress document exists when a Goal is created or manually updated.
 */
async function syncManualGoalProgress(userId, goal) {
  const tasks = await Task.find({ userId, goalId: goal._id }).select('isCompleted').lean();
  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.isCompleted).length;

  const completionPercentage =
    totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : goal.progress;

  return Progress.findOneAndUpdate(
    { userId, goalId: goal._id },
    {
      $set: {
        completedTasks,
        totalTasks,
        completionPercentage,
        updatedAt: new Date(),
      },
    },
    { upsert: true, returnDocument: 'after' }
  );
}

/**
 * Builds weekly (last 7 days) and monthly (last 30 days or last 4 weeks) completion stats.
 */
async function buildAnalyticsSummary(userId, prefetched = {}) {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const sevenDaysAgo = new Date(startOfToday);
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);

  const thirtyDaysAgo = new Date(startOfToday);
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 29);

  const [goals, tasks, progressRecords] = await Promise.all([
    prefetched.goals ? Promise.resolve(prefetched.goals) : Goal.find({ userId }).lean(),
    prefetched.tasks ? Promise.resolve(prefetched.tasks) : Task.find({ userId }).lean(),
    Progress.find({ userId }).populate('goalId', 'title category status').lean(),
  ]);

  // Weekly chart: 7 daily buckets
  const weeklyLabels = [];
  const weeklyCompleted = [];
  const weeklyCreated = [];
  const dayFormatter = new Intl.DateTimeFormat('en-US', { weekday: 'short' });

  for (let i = 0; i < 7; i += 1) {
    const dayStart = new Date(sevenDaysAgo);
    dayStart.setDate(sevenDaysAgo.getDate() + i);
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayStart.getDate() + 1);

    weeklyLabels.push(dayFormatter.format(dayStart));

    const completedOnDay = tasks.filter((t) => {
      if (!t.isCompleted) return false;
      const ref = t.completedAt ? new Date(t.completedAt) : new Date(t.dueDate);
      return ref >= dayStart && ref < dayEnd;
    }).length;

    const scheduledOnDay = tasks.filter((t) => {
      const ref = new Date(t.dueDate);
      return ref >= dayStart && ref < dayEnd;
    }).length;

    weeklyCompleted.push(completedOnDay);
    weeklyCreated.push(scheduledOnDay);
  }

  // Monthly chart: 5 buckets of 6 days covering the last 30 days
  const monthlyLabels = [];
  const monthlyCompletionRates = [];
  const monthlyCompletedCounts = [];
  const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });

  for (let i = 0; i < 5; i += 1) {
    const bucketStart = new Date(thirtyDaysAgo);
    bucketStart.setDate(thirtyDaysAgo.getDate() + i * 6);
    const bucketEnd = new Date(bucketStart);
    bucketEnd.setDate(bucketStart.getDate() + 6);

    monthlyLabels.push(shortDate.format(bucketStart));

    const bucketTasks = tasks.filter((t) => {
      const due = new Date(t.dueDate);
      const completed = t.completedAt ? new Date(t.completedAt) : null;
      return (
        (due >= bucketStart && due < bucketEnd) ||
        (completed && completed >= bucketStart && completed < bucketEnd)
      );
    });

    const completedCount = bucketTasks.filter((t) => t.isCompleted).length;
    const rate =
      bucketTasks.length > 0 ? Math.round((completedCount / bucketTasks.length) * 100) : 0;

    monthlyCompletedCounts.push(completedCount);
    monthlyCompletionRates.push(rate);
  }

  // Category breakdown
  const categoryMap = {};
  for (const goal of goals) {
    if (!categoryMap[goal.category]) {
      categoryMap[goal.category] = { total: 0, completed: 0, avgProgress: 0, sumProgress: 0 };
    }
    categoryMap[goal.category].total += 1;
    if (goal.status === 'completed') categoryMap[goal.category].completed += 1;
    categoryMap[goal.category].sumProgress += goal.progress || 0;
  }

  const categoryBreakdown = Object.entries(categoryMap).map(([category, stats]) => ({
    category,
    total: stats.total,
    completed: stats.completed,
    avgProgress: stats.total > 0 ? Math.round(stats.sumProgress / stats.total) : 0,
  }));

  // Consistency streak (consecutive days up to today with >= 1 completed task)
  let streak = 0;
  for (let offset = 0; offset < 60; offset += 1) {
    const checkStart = new Date(startOfToday);
    checkStart.setDate(startOfToday.getDate() - offset);
    const checkEnd = new Date(checkStart);
    checkEnd.setDate(checkStart.getDate() + 1);

    const hasCompletion = tasks.some((t) => {
      if (!t.isCompleted) return false;
      const ref = t.completedAt ? new Date(t.completedAt) : new Date(t.dueDate);
      return ref >= checkStart && ref < checkEnd;
    });

    if (hasCompletion) {
      streak += 1;
    } else if (offset === 0) {
      // Allow today to still be in progress without breaking yesterday's streak
      continue;
    } else {
      break;
    }
  }

  const totalGoals = goals.length;
  const completedGoals = goals.filter((g) => g.status === 'completed').length;
  const activeGoals = goals.filter((g) => g.status === 'in_progress' || g.status === 'not_started').length;
  const overallGoalProgress =
    totalGoals > 0
      ? Math.round(goals.reduce((acc, g) => acc + (g.progress || 0), 0) / totalGoals)
      : 0;

  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.isCompleted).length;

  return {
    overview: {
      totalGoals,
      activeGoals,
      completedGoals,
      overallGoalProgress,
      totalTasks,
      completedTasks,
      taskCompletionRate: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
      streakDays: streak,
    },
    weekly: {
      labels: weeklyLabels,
      completed: weeklyCompleted,
      scheduled: weeklyCreated,
    },
    monthly: {
      labels: monthlyLabels,
      completionRates: monthlyCompletionRates,
      completedCounts: monthlyCompletedCounts,
    },
    categoryBreakdown,
    goalProgress: progressRecords,
  };
}

module.exports = {
  syncGoalProgress,
  syncManualGoalProgress,
  buildAnalyticsSummary,
};
