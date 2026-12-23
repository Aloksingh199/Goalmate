import { api } from './api.js';
import {
  renderOverviewWeeklyChart,
  renderAnalyticsWeeklyChart,
  renderAnalyticsMonthlyChart,
  renderAnalyticsCategoryChart,
} from './charts.js';
import {
  getNotificationPermission,
  requestNotificationPermission,
  showBrowserNotification,
  startReminderScheduler,
} from './notifications.js';

const state = {
  currentView: 'overview',
  user: null,
  quote: null,
  analytics: null,
  goals: [],
  tasks: [],
  reminders: [],
  chatHistory: [],
  stopScheduler: null,
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDateInput(dateVal) {
  if (!dateVal) return new Date().toISOString().slice(0, 10);
  return new Date(dateVal).toISOString().slice(0, 10);
}

function formatDisplayDate(dateVal) {
  if (!dateVal) return '—';
  return new Date(dateVal).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 3600);
}

function openModal(id) {
  document.getElementById(id).classList.remove('hidden');
}

function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
}

document.querySelectorAll('[data-close-modal]').forEach((btn) => {
  btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
});

// ==================== NAVIGATION & MOBILE DRAWER ====================
const sidebar = document.getElementById('sidebar');
const sidebarOverlay = document.getElementById('sidebarOverlay');

function toggleSidebar(forceOpen) {
  const isOpen = typeof forceOpen === 'boolean' ? forceOpen : !sidebar.classList.contains('open');
  sidebar.classList.toggle('open', isOpen);
  sidebarOverlay.classList.toggle('open', isOpen);
  document.body.style.overflow = isOpen && window.innerWidth <= 860 ? 'hidden' : '';
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && sidebar.classList.contains('open')) {
    toggleSidebar(false);
  }
});

document.getElementById('mobileMenuBtn').addEventListener('click', () => toggleSidebar(true));
sidebarOverlay.addEventListener('click', () => toggleSidebar(false));

const VIEW_HEADERS = {
  overview: ['Overview', 'Stay consistent and turn daily actions into lasting wins.'],
  goals: ['Goals', 'Dream It. Plan It. Achieve It — track every milestone.'],
  tasks: ['Daily Tasks', 'Execute bite-sized tasks to move your goals forward.'],
  analytics: ['Progress Analytics', 'Visualize your weekly momentum and monthly consistency.'],
  coach: ['AI Motivation Coach', 'Personalized Groq AI encouragement grounded in your progress.'],
  reminders: ['Reminders & Alerts', 'Schedule custom nudges with browser notifications.'],
  profile: ['Profile & Security', 'Manage your profile, password, and account data.'],
};

function switchView(viewName) {
  state.currentView = viewName;
  document.querySelectorAll('.view-section').forEach((sec) => sec.classList.add('hidden'));
  document.getElementById(`view-${viewName}`)?.classList.remove('hidden');

  document.querySelectorAll('.nav-item').forEach((item) => {
    item.classList.toggle('active', item.dataset.view === viewName);
  });

  const [title, subtitle] = VIEW_HEADERS[viewName] || ['GoalMate', ''];
  document.getElementById('viewHeading').textContent =
    viewName === 'overview' && state.user ? `Welcome back, ${state.user.name.split(' ')[0]}!` : title;
  document.getElementById('viewSubheading').textContent = subtitle;

  toggleSidebar(false);

  if (viewName === 'analytics') {
    renderAnalyticsCharts();
  }
  if (viewName === 'coach') {
    loadChatHistory();
  }
}

document.querySelectorAll('.nav-item').forEach((btn) => {
  btn.addEventListener('click', () => switchView(btn.dataset.view));
});

document.querySelectorAll('[data-goto-view]').forEach((btn) => {
  btn.addEventListener('click', () => switchView(btn.dataset.gotoView));
});

// ==================== RENDERING ====================
function renderAvatar(el, user) {
  if (!el || !user) return;
  if (user.profileImage) {
    el.innerHTML = `<img src="${escapeHtml(user.profileImage)}" alt="${escapeHtml(user.name)}" />`;
  } else {
    el.textContent = (user.name || 'G').charAt(0).toUpperCase();
  }
}

function renderUserInfo() {
  if (!state.user) return;
  const handle = state.user.username ? `@${state.user.username}` : state.user.email || '';
  document.getElementById('sidebarUserName').textContent = state.user.name;
  document.getElementById('sidebarUserEmail').textContent = handle;
  renderAvatar(document.getElementById('sidebarAvatar'), state.user);

  if (state.currentView === 'overview') {
    document.getElementById('viewHeading').textContent = `Welcome back, ${state.user.name.split(' ')[0]}!`;
  }

  // Profile View fields
  document.getElementById('profileDisplayEmail').textContent = handle;
  const badge = document.getElementById('profileUsernameBadge');
  if (badge && state.user.username) {
    badge.textContent = handle;
  }
  document.getElementById('profileJoinedDate').textContent = `Member since ${formatDisplayDate(state.user.createdAt)}`;
  document.getElementById('profileNameInput').value = state.user.name || '';
  document.getElementById('profileImageInput').value = state.user.profileImage || '';
  document.getElementById('profileBioInput').value = state.user.bio || '';
  renderAvatar(document.getElementById('profileAvatarPreview'), state.user);
}

function renderQuote() {
  if (!state.quote) return;
  document.getElementById('quoteTag').textContent = `DAILY INSPIRATION • ${(state.quote.tag || 'FOCUS').toUpperCase()}`;
  document.getElementById('quoteText').textContent = `“${state.quote.text}”`;
  document.getElementById('quoteAuthor').textContent = `— ${state.quote.author}`;
}

function renderOverview() {
  const ov = state.analytics?.overview || {
    totalGoals: 0,
    activeGoals: 0,
    completedGoals: 0,
    overallGoalProgress: 0,
    totalTasks: 0,
    completedTasks: 0,
    taskCompletionRate: 0,
    streakDays: 0,
  };

  document.getElementById('kpiActiveGoals').textContent = ov.activeGoals;
  document.getElementById('kpiGoalsSub').textContent = `${ov.completedGoals} of ${ov.totalGoals} goals completed`;
  document.getElementById('kpiCompletedTasks').textContent = ov.completedTasks;
  document.getElementById('kpiTasksSub').textContent = `${ov.taskCompletionRate}% of ${ov.totalTasks} tasks done`;
  document.getElementById('kpiOverallProgress').textContent = `${ov.overallGoalProgress}%`;
  document.getElementById('kpiStreakDays').textContent = `${ov.streakDays}d`;

  renderOverviewWeeklyChart(
    document.getElementById('overviewWeeklyChart'),
    state.analytics?.weekly
  );

  // Overview Tasks (top 5 pending or today's tasks)
  const overviewTasksEl = document.getElementById('overviewTasksList');
  const focusTasks = state.tasks.slice(0, 5);
  if (focusTasks.length === 0) {
    overviewTasksEl.innerHTML = `
      <div class="empty-state">
        <h4>No tasks scheduled yet</h4>
        <p>Add daily tasks to start tracking momentum.</p>
      </div>`;
  } else {
    overviewTasksEl.innerHTML = focusTasks.map(renderTaskRowHtml).join('');
    bindTaskItemEvents(overviewTasksEl);
  }

  // Overview Reminders
  const overviewRemEl = document.getElementById('overviewRemindersList');
  const activeRems = state.reminders.filter((r) => r.isActive).slice(0, 4);
  if (activeRems.length === 0) {
    overviewRemEl.innerHTML = `
      <div class="empty-state">
        <h4>No active reminders</h4>
        <p>Schedule a reminder to receive browser notifications.</p>
      </div>`;
  } else {
    overviewRemEl.innerHTML = activeRems
      .map(
        (r) => `
      <div class="reminder-item">
        <div>
          <div style="font-weight:700;font-size:0.92rem;">${escapeHtml(r.title)}</div>
          <div style="font-size:0.8rem;color:var(--text-muted);">${escapeHtml(r.message)}</div>
        </div>
        <div class="reminder-time-pill">${formatDisplayDate(r.reminderDate)}<br/>${escapeHtml(r.reminderTime)}</div>
      </div>`
      )
      .join('');
  }
}

function populateGoalDropdowns() {
  const selects = [
    document.getElementById('taskGoalSelect'),
    document.getElementById('taskGoalFilter'),
  ];
  selects.forEach((select, idx) => {
    if (!select) return;
    const prev = select.value;
    const baseOption = idx === 0 ? '<option value="">Standalone Daily Task</option>' : '<option value="">All Goals</option>';
    select.innerHTML =
      baseOption +
      state.goals
        .map((g) => `<option value="${escapeHtml(g._id)}">${escapeHtml(g.title)}</option>`)
        .join('');
    if (prev) select.value = prev;
  });
}

function renderGoals(goalsToRender = state.goals) {
  const grid = document.getElementById('goalsGrid');
  if (goalsToRender.length === 0) {
    grid.innerHTML = `
      <div class="surface-card empty-state" style="grid-column: 1 / -1;">
        <h4>No matching goals found</h4>
        <p>Create a goal to map out your deadline, priority, and milestones.</p>
      </div>`;
    return;
  }

  const statusLabels = {
    not_started: 'Not Started',
    in_progress: 'In Progress',
    completed: 'Completed',
    paused: 'Paused',
  };

  grid.innerHTML = goalsToRender
    .map(
      (goal) => `
    <article class="goal-card">
      <div class="goal-card-top">
        <span class="badge badge-category">${escapeHtml(goal.category)}</span>
        <div style="display:flex;gap:6px;">
          <span class="badge badge-${escapeHtml(goal.priority)}">${escapeHtml(goal.priority.toUpperCase())}</span>
          <span class="badge badge-${escapeHtml(goal.status)}">${escapeHtml(statusLabels[goal.status] || goal.status)}</span>
        </div>
      </div>
      <h3 class="goal-title">${escapeHtml(goal.title)}</h3>
      <p class="goal-desc">${escapeHtml(goal.description || 'No description provided.')}</p>
      <div>
        <div style="display:flex;justify-content:space-between;font-size:0.82rem;font-weight:700;margin-bottom:6px;">
          <span>Progress</span>
          <span>${Number(goal.progress || 0)}%</span>
        </div>
        <div class="progress-bar-track">
          <div class="progress-bar-fill" style="width:${Number(goal.progress || 0)}%;"></div>
        </div>
      </div>
      <div class="goal-meta">
        <span>Deadline: ${formatDisplayDate(goal.deadline)}</span>
        <span>Created ${formatDisplayDate(goal.createdAt)}</span>
      </div>
      <div class="goal-actions">
        <button type="button" class="btn btn-secondary btn-sm" data-add-task-goal="${escapeHtml(goal._id)}">+ Task</button>
        <button type="button" class="btn btn-secondary btn-sm" data-edit-goal="${escapeHtml(goal._id)}">Edit</button>
        <button type="button" class="btn btn-danger btn-sm" data-delete-goal="${escapeHtml(goal._id)}" style="margin-left:auto;">Delete</button>
      </div>
    </article>`
    )
    .join('');

  grid.querySelectorAll('[data-edit-goal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const goal = state.goals.find((g) => g._id === btn.dataset.editGoal);
      if (goal) openGoalModal(goal);
    });
  });

  grid.querySelectorAll('[data-add-task-goal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openTaskModal(null, btn.dataset.addTaskGoal);
    });
  });

  grid.querySelectorAll('[data-delete-goal]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this goal and its linked tasks?')) return;
      try {
        await api.deleteGoal(btn.dataset.deleteGoal);
        showToast('Goal deleted', 'success');
        await refreshAllData();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

function renderTaskRowHtml(task) {
  const goalTitle = task.goalId?.title ? `<span class="badge badge-category">${escapeHtml(task.goalId.title)}</span>` : '';
  return `
    <div class="task-item ${task.isCompleted ? 'completed' : ''}">
      <div class="task-left">
        <button
          type="button"
          class="task-checkbox ${task.isCompleted ? 'checked' : ''}"
          data-toggle-task="${escapeHtml(task._id)}"
          aria-label="Toggle task completion"
        >${task.isCompleted ? '✓' : ''}</button>
        <div>
          <div class="task-title">${escapeHtml(task.title)}</div>
          ${task.description ? `<div style="font-size:0.82rem;color:var(--text-secondary);margin-top:2px;">${escapeHtml(task.description)}</div>` : ''}
          <div class="task-meta">
            <span>Due ${formatDisplayDate(task.dueDate)}</span>
            ${goalTitle}
          </div>
        </div>
      </div>
      <div class="task-actions">
        <button type="button" class="btn btn-ghost btn-sm" data-edit-task="${escapeHtml(task._id)}">Edit</button>
        <button type="button" class="btn btn-danger btn-sm" data-delete-task="${escapeHtml(task._id)}">✕</button>
      </div>
    </div>`;
}

function bindTaskItemEvents(container) {
  container.querySelectorAll('[data-toggle-task]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await api.toggleTask(btn.dataset.toggleTask);
        await refreshAllData();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  container.querySelectorAll('[data-edit-task]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const task = state.tasks.find((t) => t._id === btn.dataset.editTask);
      if (task) openTaskModal(task);
    });
  });

  container.querySelectorAll('[data-delete-task]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await api.deleteTask(btn.dataset.deleteTask);
        showToast('Task removed', 'success');
        await refreshAllData();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

function renderTasks(tasksToRender = state.tasks) {
  const listEl = document.getElementById('tasksList');
  if (tasksToRender.length === 0) {
    listEl.innerHTML = `
      <div class="empty-state">
        <h4>No tasks match this filter</h4>
        <p>Click "+ Add Daily Task" to break your goals into clear daily steps.</p>
      </div>`;
    return;
  }
  listEl.innerHTML = tasksToRender.map(renderTaskRowHtml).join('');
  bindTaskItemEvents(listEl);
}

function renderAnalyticsCharts() {
  if (!state.analytics) return;
  renderAnalyticsWeeklyChart(document.getElementById('analyticsWeeklyChart'), state.analytics.weekly);
  renderAnalyticsMonthlyChart(document.getElementById('analyticsMonthlyChart'), state.analytics.monthly);
  renderAnalyticsCategoryChart(
    document.getElementById('analyticsCategoryChart'),
    state.analytics.categoryBreakdown
  );

  const tbody = document.getElementById('progressTableBody');
  const rows = state.analytics.goalProgress || [];
  if (rows.length === 0) {
    tbody.innerHTML = '<tr><td colspan="3" style="color:var(--text-muted);text-align:center;">No goal progress records yet.</td></tr>';
    return;
  }
  tbody.innerHTML = rows
    .map(
      (row) => `
    <tr>
      <td><strong>${escapeHtml(row.goalId?.title || 'Goal')}</strong></td>
      <td>${row.completedTasks} / ${row.totalTasks}</td>
      <td>
        <div style="display:flex;align-items:center;gap:10px;">
          <div class="progress-bar-track" style="flex:1;min-width:80px;">
            <div class="progress-bar-fill" style="width:${row.completionPercentage}%;"></div>
          </div>
          <span style="font-weight:700;">${row.completionPercentage}%</span>
        </div>
      </td>
    </tr>`
    )
    .join('');
}

function renderReminders() {
  const listEl = document.getElementById('remindersList');
  if (state.reminders.length === 0) {
    listEl.innerHTML = `
      <div class="surface-card empty-state">
        <h4>No reminders scheduled</h4>
        <p>Create a custom reminder to stay on track with browser notifications.</p>
      </div>`;
    return;
  }

  listEl.innerHTML = state.reminders
    .map(
      (rem) => `
    <div class="reminder-item">
      <div class="reminder-main">
        <div class="reminder-time-pill">
          ${formatDisplayDate(rem.reminderDate)}<br/>${escapeHtml(rem.reminderTime)}
        </div>
        <div style="min-width:0;">
          <div style="font-weight:700;overflow-wrap:anywhere;">
            ${escapeHtml(rem.title)}
            <span class="badge ${rem.isActive ? 'badge-completed' : 'badge-not_started'}" style="margin-left:6px;">
              ${rem.isActive ? 'Active' : 'Paused'}
            </span>
          </div>
          <div style="font-size:0.86rem;color:var(--text-secondary);overflow-wrap:anywhere;">${escapeHtml(rem.message)}</div>
        </div>
      </div>
      <div class="reminder-actions">
        <button type="button" class="btn btn-secondary btn-sm" data-toggle-rem="${escapeHtml(rem._id)}">
          ${rem.isActive ? 'Pause' : 'Activate'}
        </button>
        <button type="button" class="btn btn-secondary btn-sm" data-edit-rem="${escapeHtml(rem._id)}">Edit</button>
        <button type="button" class="btn btn-danger btn-sm" data-delete-rem="${escapeHtml(rem._id)}">Delete</button>
      </div>
    </div>`
    )
    .join('');

  listEl.querySelectorAll('[data-toggle-rem]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await api.toggleReminder(btn.dataset.toggleRem);
        await loadReminders();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  listEl.querySelectorAll('[data-edit-rem]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const rem = state.reminders.find((r) => r._id === btn.dataset.editRem);
      if (rem) openReminderModal(rem);
    });
  });

  listEl.querySelectorAll('[data-delete-rem]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await api.deleteReminder(btn.dataset.deleteRem);
        showToast('Reminder deleted', 'success');
        await loadReminders();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

function renderChatHistory() {
  const container = document.getElementById('aiMessages');
  if (state.chatHistory.length === 0) {
    container.innerHTML = `
      <div class="chat-bubble chat-ai">
        Hi ${escapeHtml(state.user?.name || 'there')}! I'm GoalMate AI. Ask me for motivation, help breaking down a big goal, or focus strategies for today!
      </div>`;
    return;
  }

  container.innerHTML = state.chatHistory
    .map((entry) => {
      const time = new Date(entry.timestamp).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
      return `
        <div class="chat-bubble chat-user">
          ${escapeHtml(entry.message)}
          <span class="chat-time">${time}</span>
        </div>
        <div class="chat-bubble chat-ai">
          ${escapeHtml(entry.response)}
          <span class="chat-time">GoalMate AI • ${time}</span>
        </div>`;
    })
    .join('');

  container.scrollTop = container.scrollHeight;
}

// ==================== DATA LOADERS ====================
async function refreshAllData() {
  const data = await api.getDashboard();
  state.user = data.user;
  state.quote = data.quote;
  state.analytics = data.analytics;
  state.goals = data.goals;
  state.tasks = data.tasks;
  state.reminders = data.reminders;

  // Also fetch all reminders (including paused) for reminders tab
  const remRes = await api.getReminders();
  state.reminders = remRes.reminders;

  renderUserInfo();
  renderQuote();
  populateGoalDropdowns();
  renderOverview();
  await applyGoalFilters();
  await applyTaskFilters();
  renderReminders();
  if (state.currentView === 'analytics') {
    renderAnalyticsCharts();
  }
}

async function applyGoalFilters() {
  const search = document.getElementById('goalSearchInput').value.trim();
  const status = document.getElementById('goalStatusFilter').value;
  const category = document.getElementById('goalCategoryFilter').value;

  if (!search && !status && !category) {
    renderGoals(state.goals);
    return;
  }

  const res = await api.getGoals({ search, status, category });
  renderGoals(res.goals);
}

async function applyTaskFilters() {
  const due = document.getElementById('taskDueFilter').value;
  const goalId = document.getElementById('taskGoalFilter').value;
  const isCompleted = document.getElementById('taskCompletedFilter').value;

  if (due === 'all' && !goalId && !isCompleted) {
    renderTasks(state.tasks);
    return;
  }

  const res = await api.getTasks({ due, goalId, isCompleted });
  renderTasks(res.tasks);
}

async function loadReminders() {
  const res = await api.getReminders();
  state.reminders = res.reminders;
  renderReminders();
  renderOverview();
}

async function loadChatHistory() {
  const res = await api.getChatHistory();
  state.chatHistory = res.history;
  renderChatHistory();
}

// ==================== MODALS & FORM HANDLERS ====================
function openGoalModal(goal = null) {
  document.getElementById('goalModalTitle').textContent = goal ? 'Edit Goal' : 'Create New Goal';
  document.getElementById('goalIdInput').value = goal?._id || '';
  document.getElementById('goalTitleInput').value = goal?.title || '';
  document.getElementById('goalDescInput').value = goal?.description || '';
  document.getElementById('goalCategoryInput').value = goal?.category || 'Career';
  document.getElementById('goalPriorityInput').value = goal?.priority || 'medium';
  document.getElementById('goalDeadlineInput').value = formatDateInput(goal?.deadline);
  document.getElementById('goalStatusInput').value = goal?.status || 'not_started';
  const pct = goal?.progress ?? 0;
  document.getElementById('goalProgressInput').value = pct;
  document.getElementById('goalProgressVal').textContent = pct;
  openModal('goalModal');
}

function openTaskModal(task = null, preselectedGoalId = '') {
  document.getElementById('taskModalTitle').textContent = task ? 'Edit Task' : 'Add Daily Task';
  document.getElementById('taskIdInput').value = task?._id || '';
  document.getElementById('taskTitleInput').value = task?.title || '';
  document.getElementById('taskDescInput').value = task?.description || '';
  document.getElementById('taskDueInput').value = formatDateInput(task?.dueDate);
  const gid = task?.goalId?._id || task?.goalId || preselectedGoalId || '';
  document.getElementById('taskGoalSelect').value = gid;
  openModal('taskModal');
}

function openReminderModal(rem = null) {
  document.getElementById('reminderModalTitle').textContent = rem ? 'Edit Reminder' : 'Schedule Reminder';
  document.getElementById('reminderIdInput').value = rem?._id || '';
  document.getElementById('reminderTitleInput').value = rem?.title || '';
  document.getElementById('reminderMsgInput').value = rem?.message || '';
  document.getElementById('reminderDateInput').value = formatDateInput(rem?.reminderDate);
  document.getElementById('reminderTimeInput').value = rem?.reminderTime || '09:00';
  openModal('reminderModal');
}

document.getElementById('goalProgressInput').addEventListener('input', (e) => {
  document.getElementById('goalProgressVal').textContent = e.target.value;
});

document.getElementById('quickAddGoalBtn').addEventListener('click', () => openGoalModal());
document.getElementById('addGoalBtn').addEventListener('click', () => openGoalModal());
document.getElementById('addTaskBtn').addEventListener('click', () => openTaskModal());
document.getElementById('addReminderBtn').addEventListener('click', () => openReminderModal());

document.getElementById('goalForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('goalIdInput').value;
  const payload = {
    title: document.getElementById('goalTitleInput').value.trim(),
    description: document.getElementById('goalDescInput').value.trim(),
    category: document.getElementById('goalCategoryInput').value,
    priority: document.getElementById('goalPriorityInput').value,
    deadline: document.getElementById('goalDeadlineInput').value,
    status: document.getElementById('goalStatusInput').value,
    progress: Number(document.getElementById('goalProgressInput').value),
  };

  try {
    if (id) {
      await api.updateGoal(id, payload);
      showToast('Goal updated!', 'success');
    } else {
      await api.createGoal(payload);
      showToast('Goal created!', 'success');
    }
    closeModal('goalModal');
    await refreshAllData();
  } catch (err) {
    showToast(err.message, 'error');
  }
});

document.getElementById('taskForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('taskIdInput').value;
  const payload = {
    title: document.getElementById('taskTitleInput').value.trim(),
    description: document.getElementById('taskDescInput').value.trim(),
    dueDate: document.getElementById('taskDueInput').value,
    goalId: document.getElementById('taskGoalSelect').value || null,
  };

  try {
    if (id) {
      await api.updateTask(id, payload);
      showToast('Task updated!', 'success');
    } else {
      await api.createTask(payload);
      showToast('Task added!', 'success');
    }
    closeModal('taskModal');
    await refreshAllData();
  } catch (err) {
    showToast(err.message, 'error');
  }
});

document.getElementById('reminderForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('reminderIdInput').value;
  const payload = {
    title: document.getElementById('reminderTitleInput').value.trim(),
    message: document.getElementById('reminderMsgInput').value.trim(),
    reminderDate: document.getElementById('reminderDateInput').value,
    reminderTime: document.getElementById('reminderTimeInput').value,
  };

  try {
    if (id) {
      await api.updateReminder(id, payload);
      showToast('Reminder updated!', 'success');
    } else {
      await api.createReminder(payload);
      showToast('Reminder scheduled!', 'success');
    }
    closeModal('reminderModal');
    await loadReminders();
  } catch (err) {
    showToast(err.message, 'error');
  }
});

// Filters
['goalSearchInput', 'goalStatusFilter', 'goalCategoryFilter'].forEach((id) => {
  document.getElementById(id).addEventListener('input', () => applyGoalFilters().catch((e) => showToast(e.message, 'error')));
  document.getElementById(id).addEventListener('change', () => applyGoalFilters().catch((e) => showToast(e.message, 'error')));
});

['taskDueFilter', 'taskGoalFilter', 'taskCompletedFilter'].forEach((id) => {
  document.getElementById(id).addEventListener('change', () => applyTaskFilters().catch((e) => showToast(e.message, 'error')));
});

// Quotes & Quick Boost
document.getElementById('refreshQuoteBtn').addEventListener('click', async () => {
  try {
    const res = await api.getQuote(true, state.quote?.text || '');
    state.quote = res.quote;
    renderQuote();
  } catch (err) {
    showToast(err.message, 'error');
  }
});

document.getElementById('quickBoostBtn').addEventListener('click', async () => {
  const btn = document.getElementById('quickBoostBtn');
  const out = document.getElementById('quickBoostOutput');
  btn.disabled = true;
  btn.textContent = 'Generating boost...';
  try {
    const res = await api.motivate(
      'Give me a concise, energizing motivation boost and 2 immediate actions based on my current goals and tasks.'
    );
    out.textContent = res.chat.response;
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = '✨ Motivate Me Now';
  }
});

// AI Coach Chat
async function sendAiMessage(message) {
  const sendBtn = document.getElementById('aiSendBtn');
  const input = document.getElementById('aiMessageInput');
  sendBtn.disabled = true;
  sendBtn.textContent = 'Thinking...';

  try {
    const res = await api.motivate(message);
    state.chatHistory.push(res.chat);
    renderChatHistory();
    input.value = '';
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    sendBtn.disabled = false;
    sendBtn.textContent = 'Send';
  }
}

document.getElementById('aiChatForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = document.getElementById('aiMessageInput').value.trim();
  if (!msg) return;
  await sendAiMessage(msg);
});

document.querySelectorAll('.prompt-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    sendAiMessage(chip.dataset.prompt);
  });
});

document.getElementById('clearChatBtn').addEventListener('click', async () => {
  if (!confirm('Clear your AI Coach conversation history?')) return;
  try {
    await api.clearChatHistory();
    state.chatHistory = [];
    renderChatHistory();
    showToast('Chat history cleared', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
});

// ==================== NOTIFICATIONS UI ====================
function updateNotificationStatusUI() {
  const perm = getNotificationPermission();
  const textMap = {
    granted: 'Enabled — you will receive desktop/browser alerts for active reminders.',
    denied: 'Blocked in browser settings. Enable notifications in site permissions.',
    default: 'Not yet enabled. Click "Allow Notifications" to turn on reminder alerts.',
    unsupported: 'Web Notifications API is not supported in this browser.',
  };

  document.getElementById('notifPermissionText').textContent = textMap[perm] || perm;
  const topBtn = document.getElementById('notifStatusBtn');
  topBtn.textContent = perm === 'granted' ? '🔔 Alerts Active' : '🔔 Enable Alerts';
}

async function handleEnableNotifications() {
  const perm = await requestNotificationPermission();
  updateNotificationStatusUI();
  if (perm === 'granted') {
    showToast('Browser notifications enabled!', 'success');
  } else {
    showToast(`Notification permission: ${perm}`, 'info');
  }
}

document.getElementById('notifStatusBtn').addEventListener('click', handleEnableNotifications);
document.getElementById('requestNotifBtn').addEventListener('click', handleEnableNotifications);
document.getElementById('testNotifBtn').addEventListener('click', async () => {
  if (getNotificationPermission() !== 'granted') {
    await handleEnableNotifications();
  }
  const ok = showBrowserNotification(
    'GoalMate Reminder Test',
    'Dream It. Plan It. Achieve It. Your browser notifications are working!'
  );
  if (!ok) {
    showToast('Allow browser notifications first to preview an alert.', 'error');
  }
});

// ==================== PROFILE & ACCOUNT ====================
document.getElementById('profileForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const payload = {
      name: document.getElementById('profileNameInput').value.trim(),
      profileImage: document.getElementById('profileImageInput').value.trim(),
      bio: document.getElementById('profileBioInput').value.trim(),
    };
    const res = await api.updateProfile(payload);
    state.user = res.user;
    renderUserInfo();
    showToast('Profile saved!', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
});

document.getElementById('changePasswordForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const currentPassword = document.getElementById('currentPasswordInput').value;
  const newPassword = document.getElementById('newPasswordInput').value;
  const confirmNewPassword = document.getElementById('confirmNewPasswordInput').value;

  if (newPassword !== confirmNewPassword) {
    showToast('New passwords do not match.', 'error');
    return;
  }

  const btn = document.getElementById('changePasswordBtn');
  btn.disabled = true;
  btn.textContent = 'Updating...';
  try {
    await api.changePassword({ currentPassword, newPassword });
    document.getElementById('changePasswordForm').reset();
    showToast('Password updated successfully!', 'success');
  } catch (err) {
    showToast(err.message || 'Failed to update password.', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Update Password';
  }
});

async function handleLogout() {
  if (state.stopScheduler) state.stopScheduler();
  try {
    await api.logout();
  } catch {
    // Redirect even if network call fails
  }
  window.location.href = '/';
}

document.getElementById('logoutBtn').addEventListener('click', handleLogout);
document.getElementById('profileLogoutBtn').addEventListener('click', handleLogout);

document.getElementById('deleteAccountBtn').addEventListener('click', async () => {
  if (!confirm('Permanently delete your GoalMate account, goals, tasks, reminders, and AI chat history?')) {
    return;
  }
  try {
    await api.deleteProfile();
    window.location.href = '/';
  } catch (err) {
    showToast(err.message || 'Failed to delete account.', 'error');
  }
});

// ==================== DASHBOARD INITIALIZATION ====================
async function initDashboard() {
  try {
    await api.getAuthMe();
  } catch {
    window.location.href = '/';
    return;
  }

  try {
    await refreshAllData();
    updateNotificationStatusUI();

    if (!state.stopScheduler) {
      state.stopScheduler = startReminderScheduler({
        getReminders: () => state.reminders,
        onNotify: async (reminder) => {
          try {
            await api.markReminderNotified(reminder._id);
            reminder.lastNotifiedAt = new Date().toISOString();
          } catch (_) {
            // Non-blocking
          }
        },
      });
    }
  } catch (err) {
    if (err.status === 401) {
      window.location.href = '/';
      return;
    }
    console.error(err);
    showToast(err.message || 'Failed to load dashboard data', 'error');
  } finally {
    document.getElementById('loadingOverlay')?.classList.add('hidden');
  }
}

initDashboard();
