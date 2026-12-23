const { getEnv } = require('../config/env');
const Goal = require('../models/Goal');
const Task = require('../models/Task');
const ChatHistory = require('../models/ChatHistory');
const { buildAnalyticsSummary } = require('./progressService');

const GROQ_CHAT_COMPLETIONS_URL = 'https://api.groq.com/openai/v1/chat/completions';

function buildUserContextPrompt(user, goals, tasks, analytics) {
  const activeGoals = goals
    .filter((g) => g.status !== 'completed')
    .slice(0, 6)
    .map(
      (g) =>
        `- "${g.title}" (${g.category}, priority: ${g.priority}, progress: ${g.progress}%, status: ${g.status}, deadline: ${new Date(g.deadline).toISOString().slice(0, 10)})`
    );

  const pendingTasks = tasks
    .filter((t) => !t.isCompleted)
    .slice(0, 8)
    .map((t) => `- "${t.title}" (due: ${new Date(t.dueDate).toISOString().slice(0, 10)})`);

  return [
    `User Name: ${user.name}`,
    `Current Streak: ${analytics.overview.streakDays} day(s)`,
    `Overall Goal Progress: ${analytics.overview.overallGoalProgress}% (${analytics.overview.completedGoals}/${analytics.overview.totalGoals} goals completed)`,
    `Task Completion Rate: ${analytics.overview.taskCompletionRate}% (${analytics.overview.completedTasks}/${analytics.overview.totalTasks} tasks completed)`,
    activeGoals.length > 0
      ? `Active Goals:\n${activeGoals.join('\n')}`
      : 'Active Goals: None created yet.',
    pendingTasks.length > 0
      ? `Upcoming Pending Tasks:\n${pendingTasks.join('\n')}`
      : 'Upcoming Pending Tasks: None pending.',
  ].join('\n');
}

function buildFallbackMotivation(user, analytics, goals, userMessage) {
  const topGoal = goals.find((g) => g.status !== 'completed');
  const streak = analytics.overview.streakDays;
  const pct = analytics.overview.overallGoalProgress;

  const lines = [
    `Hey ${user.name}! Remember GoalMate's motto: Dream It. Plan It. Achieve It.`,
    topGoal
      ? `Right now, your key focus can be "${topGoal.title}" (${topGoal.progress}% complete). Pick just one small 15-minute step toward it today.`
      : `You haven't added an active goal yet—start by creating one clear, meaningful goal with 2-3 bite-sized tasks.`,
    streak > 0
      ? `You're on a ${streak}-day consistency streak with ${pct}% overall goal progress—keep that momentum alive!`
      : `Complete just one task today to kick off your consistency streak!`,
  ];

  if (userMessage) {
    lines.push(
      `(Note: Groq API key is not configured on the server yet, so this is an offline coaching boost. Add GROQ_API_KEY in .env to enable live Groq AI responses.)`
    );
  }

  return lines.join('\n\n');
}

async function callGroqChatCompletions({ apiKey, model, messages, temperature, maxCompletionTokens }) {
  const body = {
    model,
    messages,
    temperature,
    max_completion_tokens: maxCompletionTokens,
  };

  if (model.includes('gpt-oss')) {
    body.reasoning_effort = 'low';
  }

  const response = await fetch(GROQ_CHAT_COMPLETIONS_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errMsg = data?.error?.message || `Groq API request failed (${response.status})`;
    const err = new Error(errMsg);
    err.statusCode = response.status === 401 ? 502 : response.status;
    throw err;
  }

  return data;
}

async function generateMotivationalReply({ user, message, aiClientOverride }) {
  const [goals, tasks, analytics, recentHistory] = await Promise.all([
    Goal.find({ userId: user._id }).sort({ createdAt: -1 }).lean(),
    Task.find({ userId: user._id }).sort({ dueDate: 1 }).lean(),
    buildAnalyticsSummary(user._id),
    ChatHistory.find({ userId: user._id }).sort({ timestamp: -1 }).limit(6).lean(),
  ]);

  const { groqApiKey, groqModel } = getEnv();
  const hasRealGroqKey = Boolean(groqApiKey && groqApiKey !== 'your_groq_api_key_here');
  const contextSummary = buildUserContextPrompt(user, goals, tasks, analytics);

  let replyText = '';
  let source = 'groq';

  if (!hasRealGroqKey && !aiClientOverride) {
    source = 'fallback';
    replyText = buildFallbackMotivation(user, analytics, goals, message);
  } else {
    const systemPrompt = [
      'You are GoalMate AI, an energetic, empathetic, practical personal productivity & motivation coach.',
      'Tagline: Dream It. Plan It. Achieve It.',
      'Use the user real goals, tasks, and progress metrics provided below to give personalized, concrete encouragement and actionable next steps.',
      'Keep responses clear, uplifting, concise (under 180 words unless asked for a detailed plan), and structured with practical micro-actions.',
      'Never invent fake goal names or stats not present in the context.',
      '',
      '--- USER CONTEXT ---',
      contextSummary,
    ].join('\n');

    const messages = [{ role: 'system', content: systemPrompt }];

    for (const item of recentHistory.reverse()) {
      messages.push({ role: 'user', content: item.message });
      messages.push({ role: 'assistant', content: item.response });
    }

    messages.push({ role: 'user', content: message });

    const payload = {
      model: groqModel,
      messages,
      temperature: 0.75,
      max_completion_tokens: 1500,
    };

    const result = aiClientOverride
      ? await aiClientOverride.chat.completions.create(payload)
      : await callGroqChatCompletions({
          apiKey: groqApiKey,
          model: groqModel,
          messages,
          temperature: 0.75,
          maxCompletionTokens: 1500,
        });

    replyText = (result?.choices?.[0]?.message?.content || '').trim();
    if (!replyText) {
      replyText = buildFallbackMotivation(user, analytics, goals, '');
      source = 'fallback';
    }
  }

  const saved = await ChatHistory.create({
    userId: user._id,
    message,
    response: replyText,
    timestamp: new Date(),
  });

  return {
    chat: saved,
    source,
  };
}

module.exports = {
  generateMotivationalReply,
  buildUserContextPrompt,
};
