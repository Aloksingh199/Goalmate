const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');

const { connectDB, disconnectDB } = require('../src/config/db');
const { createApp } = require('../src/app');
const User = require('../src/models/User');
const Session = require('../src/models/Session');
const Goal = require('../src/models/Goal');
const Task = require('../src/models/Task');
const Reminder = require('../src/models/Reminder');
const Progress = require('../src/models/Progress');
const ChatHistory = require('../src/models/ChatHistory');

let mongoServer;
let app;
let capturedPrompts = [];

async function registerUser(username, password, name) {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ username, password, name })
    .expect(201);
  return { user: res.body.user, token: res.body.token };
}

describe('GoalMate Full-Stack API & Business Logic Tests', () => {
  before(async () => {
    process.env.GROQ_API_KEY = 'test-secret-groq-key';

    mongoServer = await MongoMemoryServer.create();
    await connectDB(mongoServer.getUri());

    app = createApp({
      disableRateLimit: true,
      aiClientOverride: {
        chat: {
          completions: {
            create: async ({ messages }) => {
              capturedPrompts.push(messages.map((m) => m.content).join('\n'));
              return {
                choices: [
                  {
                    message: {
                      content:
                        'Keep pushing forward! Focus on completing your next high-priority task today.',
                    },
                  },
                ],
              };
            },
          },
        },
      },
    });
  });

  after(async () => {
    await disconnectDB();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  beforeEach(async () => {
    capturedPrompts = [];
    await Promise.all([
      User.deleteMany({}),
      Session.deleteMany({}),
      Goal.deleteMany({}),
      Task.deleteMany({}),
      Reminder.deleteMany({}),
      Progress.deleteMany({}),
      ChatHistory.deleteMany({}),
    ]);
  });

  it('serves health check, public HTML pages, and never leaks backend secrets', async () => {
    const health = await request(app).get('/api/health').expect(200);
    assert.equal(health.body.status, 'ok');
    assert.equal(health.body.db.connected, true);

    const cfg = await request(app).get('/api/public-config').expect(200);
    assert.equal(cfg.body.authEnabled, true);
    assert.equal(cfg.body.authMode, 'username_password');
    const bodyText = JSON.stringify(cfg.body);
    assert.equal(bodyText.includes('test-secret-groq-key'), false);

    const home = await request(app).get('/').expect(200);
    assert.match(home.text, /Unique Username/);

    const dash = await request(app).get('/dashboard').expect(200);
    assert.match(dash.text, /AI Motivation Coach/);
  });

  it('supports unique username + password register, login, change-password, and logout', async () => {
    await request(app).get('/api/goals').expect(401);
    await request(app).get('/api/goals').set('Authorization', 'Bearer bad-token').expect(401);

    // Invalid username rejected
    await request(app)
      .post('/api/auth/register')
      .send({ username: 'a b!', password: 'password123' })
      .expect(400);

    // Register Alice
    const alice = await registerUser('Alice_01', 'password123', 'Alice Johnson');
    assert.equal(alice.user.username, 'alice_01');
    assert.equal(alice.user.passwordHash, undefined);

    // Duplicate username rejected (case-insensitive)
    await request(app)
      .post('/api/auth/register')
      .send({ username: 'alice_01', password: 'otherpassword' })
      .expect(409);

    // Wrong password rejected
    await request(app)
      .post('/api/auth/login')
      .send({ username: 'alice_01', password: 'wrongpassword' })
      .expect(401);

    // Valid login succeeds
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ username: 'ALICE_01', password: 'password123' })
      .expect(200);
    assert.equal(loginRes.body.user.username, 'alice_01');
    assert.equal(loginRes.body.user.passwordHash, undefined);

    // Change password
    await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${loginRes.body.token}`)
      .send({ currentPassword: 'password123', newPassword: 'newpassword456' })
      .expect(200);

    await request(app)
      .post('/api/auth/login')
      .send({ username: 'alice_01', password: 'password123' })
      .expect(401);

    const relogin = await request(app)
      .post('/api/auth/login')
      .send({ username: 'alice_01', password: 'newpassword456' })
      .expect(200);

    // Logout revokes session token
    await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${relogin.body.token}`)
      .expect(200);

    await request(app)
      .get('/api/goals')
      .set('Authorization', `Bearer ${relogin.body.token}`)
      .expect(401);
  });

  it('supports full Goal CRUD, validation, and strict per-user isolation', async () => {
    const alice = await registerUser('alice_goals', 'password123', 'Alice');
    const bob = await registerUser('bob_goals', 'password123', 'Bob');

    await request(app)
      .post('/api/goals')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ title: '' })
      .expect(400);

    const created = await request(app)
      .post('/api/goals')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        title: 'Run a Half Marathon',
        description: 'Build weekly running endurance',
        category: 'Fitness',
        priority: 'high',
        deadline: '2027-03-01',
      })
      .expect(201);

    const goalId = created.body.goal._id;

    // Bob cannot view, update, or delete Alice's goal
    await request(app)
      .get(`/api/goals/${goalId}`)
      .set('Authorization', `Bearer ${bob.token}`)
      .expect(404);

    await request(app)
      .put(`/api/goals/${goalId}`)
      .set('Authorization', `Bearer ${bob.token}`)
      .send({ title: 'Hijacked' })
      .expect(404);

    await request(app)
      .delete(`/api/goals/${goalId}`)
      .set('Authorization', `Bearer ${bob.token}`)
      .expect(404);

    // Alice can filter, update, and delete
    const listRes = await request(app)
      .get('/api/goals?category=Fitness&search=Marathon')
      .set('Authorization', `Bearer ${alice.token}`)
      .expect(200);
    assert.equal(listRes.body.goals.length, 1);

    const updateRes = await request(app)
      .put(`/api/goals/${goalId}`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ priority: 'medium', progress: 25 })
      .expect(200);
    assert.equal(updateRes.body.goal.progress, 25);

    await request(app)
      .delete(`/api/goals/${goalId}`)
      .set('Authorization', `Bearer ${alice.token}`)
      .expect(200);

    const afterDelete = await request(app)
      .get('/api/goals')
      .set('Authorization', `Bearer ${alice.token}`)
      .expect(200);
    assert.equal(afterDelete.body.goals.length, 0);
  });

  it('automatically syncs Goal progress, Progress collection, and Analytics when Tasks are toggled', async () => {
    const alice = await registerUser('alice_tasks', 'password123', 'Alice');

    const goalRes = await request(app)
      .post('/api/goals')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        title: 'Master Node.js',
        category: 'Education',
        priority: 'high',
        deadline: '2027-01-30',
      })
      .expect(201);
    const goalId = goalRes.body.goal._id;

    const today = new Date().toISOString().slice(0, 10);
    const t1 = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ title: 'Study Mongoose schemas', goalId, dueDate: today })
      .expect(201);

    const t2 = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ title: 'Build REST routes', goalId, dueDate: today })
      .expect(201);

    const toggle1 = await request(app)
      .patch(`/api/tasks/${t1.body.task._id}/toggle`)
      .set('Authorization', `Bearer ${alice.token}`)
      .expect(200);

    assert.equal(toggle1.body.task.isCompleted, true);
    assert.equal(toggle1.body.goalProgress.completionPercentage, 50);
    assert.equal(toggle1.body.goal.status, 'in_progress');

    const toggle2 = await request(app)
      .patch(`/api/tasks/${t2.body.task._id}/toggle`)
      .set('Authorization', `Bearer ${alice.token}`)
      .expect(200);

    assert.equal(toggle2.body.goalProgress.completionPercentage, 100);
    assert.equal(toggle2.body.goal.status, 'completed');

    const analytics = await request(app)
      .get('/api/progress')
      .set('Authorization', `Bearer ${alice.token}`)
      .expect(200);

    assert.equal(analytics.body.overview.completedGoals, 1);
    assert.equal(analytics.body.overview.completedTasks, 2);
    assert.equal(analytics.body.overview.taskCompletionRate, 100);
    assert.equal(analytics.body.weekly.labels.length, 7);
    assert.equal(analytics.body.monthly.labels.length, 5);
  });

  it('manages reminders, AI motivation chat history, dashboard payload, and profile', async () => {
    const alice = await registerUser('alice_ai', 'password123', 'Alice');

    const goalRes = await request(app)
      .post('/api/goals')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        title: 'Launch SaaS MVP',
        category: 'Career',
        priority: 'high',
        deadline: '2027-04-15',
      })
      .expect(201);

    await request(app)
      .post('/api/reminders')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        title: 'Morning check-in',
        message: 'Review tasks',
        reminderDate: '2027-01-10',
        reminderTime: '25:99',
      })
      .expect(400);

    const remRes = await request(app)
      .post('/api/reminders')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        title: 'Morning check-in',
        message: 'Review top 3 priorities',
        reminderDate: '2027-01-10',
        reminderTime: '08:30',
      })
      .expect(201);

    const toggledRem = await request(app)
      .patch(`/api/reminders/${remRes.body.reminder._id}/toggle`)
      .set('Authorization', `Bearer ${alice.token}`)
      .expect(200);
    assert.equal(toggledRem.body.reminder.isActive, false);

    const aiRes = await request(app)
      .post('/api/ai/motivate')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ message: 'Motivate me to ship today!' })
      .expect(201);

    assert.equal(aiRes.body.source, 'groq');
    assert.match(capturedPrompts[0], /Launch SaaS MVP/);

    const historyRes = await request(app)
      .get('/api/ai/history')
      .set('Authorization', `Bearer ${alice.token}`)
      .expect(200);
    assert.equal(historyRes.body.history.length, 1);

    const quoteRes = await request(app)
      .get('/api/ai/quote')
      .set('Authorization', `Bearer ${alice.token}`)
      .expect(200);
    assert.ok(quoteRes.body.quote.text);

    const updatedUser = await request(app)
      .put('/api/users/me')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ name: 'Alice M.', bio: 'Consistent every day' })
      .expect(200);
    assert.equal(updatedUser.body.user.name, 'Alice M.');

    const dashboardRes = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${alice.token}`)
      .expect(200);
    assert.equal(dashboardRes.body.goals.length, 1);
    assert.equal(dashboardRes.body.goals[0]._id, goalRes.body.goal._id);

    await request(app)
      .delete('/api/users/me')
      .set('Authorization', `Bearer ${alice.token}`)
      .expect(200);

    await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${alice.token}`)
      .expect(401);
  });
});
