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
const Expense = require('../src/models/Expense');
const ExpenseBudget = require('../src/models/ExpenseBudget');
const Udhar = require('../src/models/Udhar');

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
      Expense.deleteMany({}),
      ExpenseBudget.deleteMany({}),
      Udhar.deleteMany({}),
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

  it('tracks monthly expenses, budgets, category breakdown, trend, and isolates per user', async () => {
    const alice = await registerUser('alice_exp', 'password123', 'Alice');
    const bob = await registerUser('bob_exp', 'password123', 'Bob');

    // Validation: negative or zero amount rejected
    await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ title: 'Bad', amount: 0, date: '2026-12-10' })
      .expect(400);

    // Set monthly budget for Dec 2026
    const budgetRes = await request(app)
      .put('/api/expenses/budget')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ month: '2026-12', amount: 1000, currency: 'INR' })
      .expect(200);
    assert.equal(budgetRes.body.budget.amount, 1000);

    // Add expenses in Dec 2026 and Nov 2026
    const exp1 = await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        title: 'Groceries',
        amount: 450,
        category: 'Food',
        paymentMethod: 'UPI',
        date: '2026-12-05',
      })
      .expect(201);

    await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        title: 'Metro Pass',
        amount: 200,
        category: 'Transport',
        paymentMethod: 'Card',
        date: '2026-12-12',
      })
      .expect(201);

    await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        title: 'November Rent',
        amount: 5000,
        category: 'Rent',
        paymentMethod: 'Bank Transfer',
        date: '2026-11-01',
      })
      .expect(201);

    // Bob cannot update or delete Alice's expense
    await request(app)
      .put(`/api/expenses/${exp1.body.expense._id}`)
      .set('Authorization', `Bearer ${bob.token}`)
      .send({ amount: 1 })
      .expect(404);
    await request(app)
      .delete(`/api/expenses/${exp1.body.expense._id}`)
      .set('Authorization', `Bearer ${bob.token}`)
      .expect(404);

    // Fetch Dec 2026 summary
    const decRes = await request(app)
      .get('/api/expenses?month=2026-12')
      .set('Authorization', `Bearer ${alice.token}`)
      .expect(200);
    assert.equal(decRes.body.expenses.length, 2);
    assert.equal(decRes.body.summary.totalSpent, 650);
    assert.equal(decRes.body.summary.budget, 1000);
    assert.equal(decRes.body.summary.remaining, 350);
    assert.equal(decRes.body.summary.usedPercentage, 65);
    assert.equal(decRes.body.summary.topCategory.category, 'Food');
    assert.equal(decRes.body.monthlyTrend.labels.length, 6);
    assert.equal(decRes.body.monthlyTrend.totals[4], 5000);
    assert.equal(decRes.body.monthlyTrend.totals[5], 650);

    // Filter by category
    const foodRes = await request(app)
      .get('/api/expenses?month=2026-12&category=Food')
      .set('Authorization', `Bearer ${alice.token}`)
      .expect(200);
    assert.equal(foodRes.body.expenses.length, 1);
    assert.equal(foodRes.body.summary.totalSpent, 650);

    // Update and delete
    const updated = await request(app)
      .put(`/api/expenses/${exp1.body.expense._id}`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ amount: 900 })
      .expect(200);
    assert.equal(updated.body.expense.amount, 900);

    const overRes = await request(app)
      .get('/api/expenses?month=2026-12')
      .set('Authorization', `Bearer ${alice.token}`)
      .expect(200);
    assert.equal(overRes.body.summary.totalSpent, 1100);
    assert.equal(overRes.body.summary.remaining, -100);
    assert.equal(overRes.body.summary.usedPercentage, 110);

    await request(app)
      .delete(`/api/expenses/${exp1.body.expense._id}`)
      .set('Authorization', `Bearer ${alice.token}`)
      .expect(200);

    // Delete account cleans up expenses and budgets
    await request(app)
      .delete('/api/users/me')
      .set('Authorization', `Bearer ${alice.token}`)
      .expect(200);
    assert.equal(await Expense.countDocuments({ userId: alice.user._id }), 0);
    assert.equal(await ExpenseBudget.countDocuments({ userId: alice.user._id }), 0);
  });

  it('tracks Udhar lending/borrowing, partial payments, overdue state, person grouping, and stays separate from Expenses', async () => {
    const alice = await registerUser('alice_udhar', 'password123', 'Alice');
    const bob = await registerUser('bob_udhar', 'password123', 'Bob');

    // Create overdue "Money I Gave" entry to Rahul
    const lentRes = await request(app)
      .post('/api/udhar')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        personName: 'Rahul Sharma',
        type: 'lent',
        amount: 2000,
        currency: 'INR',
        date: '2026-11-01',
        dueDate: '2026-11-15',
        notes: 'Emergency travel',
      })
      .expect(201);
    const lentId = lentRes.body.record._id;
    assert.equal(lentRes.body.record.status, 'pending');
    assert.equal(lentRes.body.record.isOverdue, true);
    assert.equal(lentRes.body.record.remainingAmount, 2000);

    // Create "Money I Borrowed" entry from Rahul
    const borrowedRes = await request(app)
      .post('/api/udhar')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        personName: 'Rahul Sharma',
        type: 'borrowed',
        amount: 500,
        currency: 'INR',
        date: '2026-12-01',
        notes: 'Dinner split',
      })
      .expect(201);
    const borrowedId = borrowedRes.body.record._id;

    // Overpayment rejected
    await request(app)
      .post(`/api/udhar/${lentId}/payments`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ amount: 2500, method: 'UPI' })
      .expect(400);

    // Partial payment on lent entry
    const pay1 = await request(app)
      .post(`/api/udhar/${lentId}/payments`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ amount: 700, method: 'UPI', note: 'First installment' })
      .expect(201);
    assert.equal(pay1.body.record.paidAmount, 700);
    assert.equal(pay1.body.record.remainingAmount, 1300);
    assert.equal(pay1.body.record.status, 'partial');
    assert.equal(pay1.body.record.isOverdue, true);
    const pay1Id = pay1.body.record.payments[0]._id;

    // Cannot reduce amount below already paid amount
    await request(app)
      .put(`/api/udhar/${lentId}`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ amount: 500 })
      .expect(400);

    // Full repayment on borrowed entry
    const repay = await request(app)
      .post(`/api/udhar/${borrowedId}/payments`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ amount: 500, method: 'Cash' })
      .expect(201);
    assert.equal(repay.body.record.status, 'settled');
    assert.equal(repay.body.record.isOverdue, false);

    // Verify summary & person-wise grouping
    const listRes = await request(app)
      .get('/api/udhar')
      .set('Authorization', `Bearer ${alice.token}`)
      .expect(200);
    assert.equal(listRes.body.summary.totalReceivable, 1300);
    assert.equal(listRes.body.summary.totalPayable, 0);
    assert.equal(listRes.body.summary.totalReceived, 700);
    assert.equal(listRes.body.summary.totalRepaid, 500);
    assert.equal(listRes.body.summary.overdueCount, 1);
    assert.equal(listRes.body.people.length, 1);
    assert.equal(listRes.body.people[0].personName, 'Rahul Sharma');
    assert.equal(listRes.body.people[0].netBalance, 1300);

    // Verify filters
    const overdueRes = await request(app)
      .get('/api/udhar?status=overdue')
      .set('Authorization', `Bearer ${alice.token}`)
      .expect(200);
    assert.equal(overdueRes.body.records.length, 1);

    // Verify strict separation from Expense Tracker (no double-counting!)
    assert.equal(await Expense.countDocuments({ userId: alice.user._id }), 0);

    // Verify per-user isolation
    await request(app)
      .get(`/api/udhar/${lentId}`)
      .set('Authorization', `Bearer ${bob.token}`)
      .expect(404);
    await request(app)
      .post(`/api/udhar/${lentId}/payments`)
      .set('Authorization', `Bearer ${bob.token}`)
      .send({ amount: 100 })
      .expect(404);
    await request(app)
      .delete(`/api/udhar/${lentId}`)
      .set('Authorization', `Bearer ${bob.token}`)
      .expect(404);

    // Deleting a payment recalculates paid/remaining/status
    const afterDelPay = await request(app)
      .delete(`/api/udhar/${lentId}/payments/${pay1Id}`)
      .set('Authorization', `Bearer ${alice.token}`)
      .expect(200);
    assert.equal(afterDelPay.body.record.paidAmount, 0);
    assert.equal(afterDelPay.body.record.remainingAmount, 2000);
    assert.equal(afterDelPay.body.record.status, 'pending');

    // Deleting account cleans up Udhar records
    await request(app)
      .delete('/api/users/me')
      .set('Authorization', `Bearer ${alice.token}`)
      .expect(200);
    assert.equal(await Udhar.countDocuments({ userId: alice.user._id }), 0);
  });
});
