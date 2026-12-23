import { api } from './api.js';
import {
  renderOverviewWeeklyChart,
  renderAnalyticsWeeklyChart,
  renderAnalyticsMonthlyChart,
  renderAnalyticsCategoryChart,
  renderExpenseCategoryChart,
  renderExpenseTrendChart,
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
  expenses: [],
  expenseData: null,
  expenseMonth: new Date().toISOString().slice(0, 7),
  udharRecords: [],
  udharPeople: [],
  udharSummary: null,
  udharViewMode: 'list',
  activeUdharPersonKey: null,
  chatHistory: [],
  stopScheduler: null,
};

const CURRENCY_SYMBOLS = {
  INR: '₹',
  USD: '$',
  EUR: '€',
  GBP: '£',
};

function formatCurrency(amount, currency = 'INR') {
  const symbol = CURRENCY_SYMBOLS[currency] || '₹';
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  const val = Number(amount || 0);
  const abs = Math.abs(val).toLocaleString(locale, {
    minimumFractionDigits: val % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return val < 0 ? `-${symbol}${abs}` : `${symbol}${abs}`;
}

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
  expenses: ['Monthly Expenses', 'Track your spending, monitor budgets, and review monthly trends.'],
  udhar: ['Udhar Manager', 'Track money you gave & borrowed, partial payments, and due dates.'],
  coach: ['AI Motivation Coach', 'Personalized Groq AI encouragement grounded in your progress.'],
  reminders: ['Reminders & Alerts', 'Schedule custom nudges with browser notifications.'],
  profile: ['Profile & Security', 'Manage your profile, password, and account data.'],
};

function syncCoachViewport() {
  const isCoach = document.body.classList.contains('coach-fullscreen');
  const root = document.documentElement;
  if (!isCoach || window.innerWidth > 860) {
    root.style.removeProperty('--vvh');
    root.style.removeProperty('--vvt');
    document.body.classList.remove('keyboard-open');
    return;
  }

  const vv = window.visualViewport;
  const visibleHeight = vv ? Math.round(vv.height) : window.innerHeight;
  const offsetTop = vv ? Math.max(0, Math.round(vv.offsetTop)) : 0;

  root.style.setProperty('--vvh', `${visibleHeight}px`);
  root.style.setProperty('--vvt', `${offsetTop}px`);

  // Detect virtual keyboard open (significant height drop vs layout viewport)
  const keyboardOpen = window.innerHeight - visibleHeight > 120;
  document.body.classList.toggle('keyboard-open', keyboardOpen);

  if (keyboardOpen) {
    const msgs = document.getElementById('aiMessages');
    if (msgs) msgs.scrollTop = msgs.scrollHeight;
  }
}

function switchView(viewName) {
  state.currentView = viewName;
  document.body.classList.toggle('coach-fullscreen', viewName === 'coach');
  syncCoachViewport();
  document.querySelectorAll('.view-section').forEach((sec) => sec.classList.add('hidden'));
  document.getElementById(`view-${viewName}`)?.classList.remove('hidden');

  document.querySelectorAll('.nav-item').forEach((item) => {
    item.classList.toggle('active', item.dataset.view === viewName);
  });

  document.querySelectorAll('.bottom-nav-item').forEach((item) => {
    item.classList.toggle('active', item.dataset.bottomView === viewName);
  });

  const [title, subtitle] = VIEW_HEADERS[viewName] || ['GoalMate', ''];
  document.getElementById('viewHeading').textContent =
    viewName === 'overview' && state.user ? `Welcome back, ${state.user.name.split(' ')[0]}!` : title;
  document.getElementById('viewSubheading').textContent = subtitle;

  toggleSidebar(false);

  if (viewName === 'analytics') {
    renderAnalyticsCharts();
  }
  if (viewName === 'expenses') {
    loadExpenses().catch((e) => showToast(e.message, 'error'));
  }
  if (viewName === 'udhar') {
    loadUdhar().catch((e) => showToast(e.message, 'error'));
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

document.querySelectorAll('[data-kpi-nav]').forEach((card) => {
  card.addEventListener('click', async () => {
    const target = card.dataset.kpiNav;
    if (target === 'goals') {
      document.getElementById('goalSearchInput').value = '';
      document.getElementById('goalStatusFilter').value = '';
      document.getElementById('goalCategoryFilter').value = '';
      switchView('goals');
      await applyGoalFilters().catch((e) => showToast(e.message, 'error'));
    } else if (target === 'completed-tasks') {
      document.getElementById('taskDueFilter').value = 'all';
      document.getElementById('taskGoalFilter').value = '';
      document.getElementById('taskCompletedFilter').value = 'true';
      switchView('tasks');
      await applyTaskFilters().catch((e) => showToast(e.message, 'error'));
    } else if (target === 'analytics' || target === 'streak') {
      switchView('analytics');
      if (target === 'streak') {
        setTimeout(() => {
          document
            .getElementById('analyticsMonthlyChart')
            ?.closest('.surface-card')
            ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 120);
      }
    }
  });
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
      <div class="reminder-item card-clickable" data-open-reminder="${escapeHtml(r._id)}" role="button" tabindex="0">
        <div>
          <div style="font-weight:700;font-size:0.92rem;">${escapeHtml(r.title)}</div>
          <div style="font-size:0.8rem;color:var(--text-muted);">${escapeHtml(r.message)}</div>
        </div>
        <div class="reminder-time-pill">${formatDisplayDate(r.reminderDate)}<br/>${escapeHtml(r.reminderTime)}</div>
      </div>`
      )
      .join('');

    overviewRemEl.querySelectorAll('[data-open-reminder]').forEach((card) => {
      const open = () => {
        const rem = state.reminders.find((item) => item._id === card.dataset.openReminder);
        if (rem) openReminderModal(rem);
      };
      card.addEventListener('click', open);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          open();
        }
      });
    });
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
    <article class="goal-card card-clickable" data-open-goal="${escapeHtml(goal._id)}" role="button" tabindex="0">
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

  grid.querySelectorAll('[data-open-goal]').forEach((card) => {
    const open = (e) => {
      if (e && e.target.closest('button, a')) return;
      const goal = state.goals.find((g) => g._id === card.dataset.openGoal);
      if (goal) openGoalModal(goal);
    };
    card.addEventListener('click', open);
    card.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target === card) {
        e.preventDefault();
        open();
      }
    });
  });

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
    <div class="task-item card-clickable ${task.isCompleted ? 'completed' : ''}" data-open-task="${escapeHtml(task._id)}" role="button" tabindex="0">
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
  container.querySelectorAll('[data-open-task]').forEach((card) => {
    const open = (e) => {
      if (e && e.target.closest('button, a')) return;
      const task = state.tasks.find((t) => t._id === card.dataset.openTask);
      if (task) openTaskModal(task);
    };
    card.addEventListener('click', open);
    card.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target === card) {
        e.preventDefault();
        open();
      }
    });
  });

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
    <tr class="card-clickable" data-open-progress-goal="${escapeHtml(row.goalId?._id || '')}" role="button" tabindex="0">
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

  tbody.querySelectorAll('[data-open-progress-goal]').forEach((row) => {
    const open = () => {
      const goal = state.goals.find((g) => g._id === row.dataset.openProgressGoal);
      if (goal) {
        openGoalModal(goal);
      } else {
        switchView('goals');
      }
    };
    row.addEventListener('click', open);
    row.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open();
      }
    });
  });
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
    <div class="reminder-item card-clickable" data-open-reminder="${escapeHtml(rem._id)}" role="button" tabindex="0">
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

  listEl.querySelectorAll('[data-open-reminder]').forEach((card) => {
    const open = (e) => {
      if (e && e.target.closest('button, a')) return;
      const rem = state.reminders.find((r) => r._id === card.dataset.openReminder);
      if (rem) openReminderModal(rem);
    };
    card.addEventListener('click', open);
    card.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target === card) {
        e.preventDefault();
        open();
      }
    });
  });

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

function debounce(fn, delayMs = 250) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delayMs);
  };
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

// ==================== MONTHLY EXPENSES ====================
function renderExpensesView() {
  const data = state.expenseData;
  if (!data) return;

  const summary = data.summary || {};
  const currency = summary.currency || 'INR';
  const symbol = CURRENCY_SYMBOLS[currency] || '₹';

  document.getElementById('expKpiTotal').textContent = formatCurrency(summary.totalSpent, currency);
  document.getElementById('expKpiCount').textContent =
    `${summary.count || 0} ${summary.count === 1 ? 'entry' : 'entries'} in ${data.month}`;

  const hasBudget = Number(summary.budget || 0) > 0;
  document.getElementById('expKpiBudget').textContent = hasBudget
    ? formatCurrency(summary.budget, currency)
    : 'Not set';
  document.getElementById('expKpiUsed').textContent = hasBudget
    ? `${summary.usedPercentage}% of budget used`
    : 'Click Set Budget to track limit';

  const remCard = document.getElementById('expRemainingCard');
  const remLabel = document.getElementById('expRemainingLabel');
  const remVal = document.getElementById('expKpiRemaining');
  remCard.classList.remove('kpi-emerald', 'kpi-amber', 'kpi-pink');

  if (!hasBudget) {
    remCard.classList.add('kpi-emerald');
    remLabel.textContent = 'Remaining';
    remVal.textContent = '—';
  } else if (summary.remaining < 0) {
    remCard.classList.add('kpi-pink');
    remLabel.textContent = 'Over Budget';
    remVal.textContent = formatCurrency(Math.abs(summary.remaining), currency);
  } else {
    remCard.classList.add(summary.usedPercentage >= 80 ? 'kpi-amber' : 'kpi-emerald');
    remLabel.textContent = 'Remaining';
    remVal.textContent = formatCurrency(summary.remaining, currency);
  }
  document.getElementById('expKpiAvg').textContent =
    `Avg ${formatCurrency(summary.avgExpense || 0, currency)} per expense`;

  if (summary.topCategory) {
    document.getElementById('expKpiTopCat').textContent = summary.topCategory.category;
    document.getElementById('expKpiTopCatSub').textContent =
      `${formatCurrency(summary.topCategory.total, currency)} (${summary.topCategory.percentage}%)`;
  } else {
    document.getElementById('expKpiTopCat').textContent = '—';
    document.getElementById('expKpiTopCatSub').textContent = 'No spending yet';
  }

  const fill = document.getElementById('expBudgetProgressFill');
  const statusText = document.getElementById('expBudgetStatusText');
  fill.classList.remove('budget-warning', 'budget-danger');
  if (!hasBudget) {
    fill.style.width = '0%';
    statusText.textContent = 'No budget set for this month';
  } else {
    fill.style.width = `${Math.min(summary.usedPercentage, 100)}%`;
    if (summary.usedPercentage > 100) {
      fill.classList.add('budget-danger');
      statusText.textContent = `Over budget by ${formatCurrency(Math.abs(summary.remaining), currency)} (${summary.usedPercentage}%)`;
    } else if (summary.usedPercentage >= 80) {
      fill.classList.add('budget-warning');
      statusText.textContent = `${formatCurrency(summary.totalSpent, currency)} of ${formatCurrency(summary.budget, currency)} (${summary.usedPercentage}%)`;
    } else {
      statusText.textContent = `${formatCurrency(summary.totalSpent, currency)} of ${formatCurrency(summary.budget, currency)} (${summary.usedPercentage}%)`;
    }
  }

  renderExpenseCategoryChart(
    document.getElementById('expenseCategoryChart'),
    data.categoryBreakdown,
    symbol
  );
  renderExpenseTrendChart(
    document.getElementById('expenseTrendChart'),
    data.monthlyTrend,
    symbol
  );

  const list = data.expenses || [];
  document.getElementById('expListMeta').textContent =
    `Showing ${list.length} ${list.length === 1 ? 'expense' : 'expenses'}`;

  const tbody = document.getElementById('expensesTableBody');
  if (list.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="6" style="color:var(--text-muted);text-align:center;padding:28px 12px;">No expenses recorded for this selection. Click "+ Add Expense" to start tracking.</td></tr>';
    return;
  }

  tbody.innerHTML = list
    .map(
      (exp) => `
    <tr class="expense-row card-clickable" data-open-expense="${escapeHtml(exp._id)}" role="button" tabindex="0">
      <td class="exp-cell-date" data-label="Date">${formatDisplayDate(exp.date)}</td>
      <td class="exp-cell-title" data-label="Expense">
        <strong>${escapeHtml(exp.title)}</strong>
        ${exp.notes ? `<div class="exp-cell-notes">${escapeHtml(exp.notes)}</div>` : ''}
      </td>
      <td class="exp-cell-cat" data-label="Category"><span class="badge badge-category">${escapeHtml(exp.category)}</span></td>
      <td class="exp-cell-pay" data-label="Payment"><span class="badge badge-not_started">${escapeHtml(exp.paymentMethod || 'UPI')}</span></td>
      <td class="exp-cell-amount" data-label="Amount">${formatCurrency(exp.amount, currency)}</td>
      <td class="exp-cell-actions" data-label="Actions">
        <span class="table-actions">
          <button type="button" class="btn btn-ghost btn-sm" data-edit-expense="${escapeHtml(exp._id)}">Edit</button>
          <button type="button" class="btn btn-danger btn-sm" data-delete-expense="${escapeHtml(exp._id)}">Delete</button>
        </span>
      </td>
    </tr>`
    )
    .join('');

  tbody.querySelectorAll('[data-open-expense]').forEach((row) => {
    const open = (e) => {
      if (e && e.target.closest('button, a')) return;
      const exp = state.expenses.find((item) => item._id === row.dataset.openExpense);
      if (exp) openExpenseModal(exp);
    };
    row.addEventListener('click', open);
    row.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target === row) {
        e.preventDefault();
        open();
      }
    });
  });

  tbody.querySelectorAll('[data-edit-expense]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const exp = state.expenses.find((item) => item._id === btn.dataset.editExpense);
      if (exp) openExpenseModal(exp);
    });
  });

  tbody.querySelectorAll('[data-delete-expense]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this expense entry?')) return;
      try {
        await api.deleteExpense(btn.dataset.deleteExpense);
        showToast('Expense deleted', 'success');
        await loadExpenses();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

async function loadExpenses() {
  const monthInput = document.getElementById('expenseMonthInput');
  if (!monthInput.value) {
    monthInput.value = state.expenseMonth;
  }
  state.expenseMonth = monthInput.value;

  const category = document.getElementById('expenseCategoryFilter').value;
  const search = document.getElementById('expenseSearchInput').value.trim();

  const res = await api.getExpenses({ month: state.expenseMonth, category, search });
  state.expenseData = res;
  state.expenses = res.expenses || [];
  renderExpensesView();
}

function openExpenseModal(exp = null) {
  document.getElementById('expenseModalTitle').textContent = exp ? 'Edit Expense' : 'Add Expense';
  document.getElementById('expenseIdInput').value = exp?._id || '';
  document.getElementById('expenseTitleInput').value = exp?.title || '';
  document.getElementById('expenseAmountInput').value = exp?.amount ?? '';
  document.getElementById('expenseCategoryInput').value = exp?.category || 'Food';
  document.getElementById('expensePaymentInput').value = exp?.paymentMethod || 'UPI';
  document.getElementById('expenseNotesInput').value = exp?.notes || '';

  const today = new Date().toISOString().slice(0, 10);
  const defaultDate = today.startsWith(state.expenseMonth) ? today : `${state.expenseMonth}-01`;
  document.getElementById('expenseDateInput').value = exp ? formatDateInput(exp.date) : defaultDate;
  openModal('expenseModal');
}

function openBudgetModal() {
  const summary = state.expenseData?.summary || {};
  document.getElementById('budgetMonthInput').value = state.expenseMonth;
  document.getElementById('budgetCurrencyInput').value = summary.currency || 'INR';
  document.getElementById('budgetAmountInput').value =
    Number(summary.budget || 0) > 0 ? summary.budget : '';
  openModal('budgetModal');
}

document.getElementById('addExpenseBtn').addEventListener('click', () => openExpenseModal());
document.getElementById('setBudgetBtn').addEventListener('click', () => openBudgetModal());

document.querySelectorAll('[data-exp-kpi]').forEach((card) => {
  card.addEventListener('click', async () => {
    const action = card.dataset.expKpi;
    if (action === 'budget' || action === 'remaining') {
      openBudgetModal();
    } else if (action === 'total') {
      document.getElementById('expenseCategoryFilter').value = '';
      document.getElementById('expenseSearchInput').value = '';
      await loadExpenses().catch((e) => showToast(e.message, 'error'));
      document
        .getElementById('expensesTableBody')
        ?.closest('.surface-card')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (action === 'top-category') {
      const topCat = state.expenseData?.summary?.topCategory?.category;
      if (topCat) {
        document.getElementById('expenseCategoryFilter').value = topCat;
        await loadExpenses().catch((e) => showToast(e.message, 'error'));
      }
      document
        .getElementById('expensesTableBody')
        ?.closest('.surface-card')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });
});

document.getElementById('expenseMonthInput').addEventListener('change', () => {
  loadExpenses().catch((e) => showToast(e.message, 'error'));
});
document.getElementById('expenseCategoryFilter').addEventListener('change', () => {
  loadExpenses().catch((e) => showToast(e.message, 'error'));
});
const debouncedLoadExpenses = debounce(() => {
  loadExpenses().catch((e) => showToast(e.message, 'error'));
});
document.getElementById('expenseSearchInput').addEventListener('input', debouncedLoadExpenses);

document.getElementById('expenseForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('expenseIdInput').value;
  const payload = {
    title: document.getElementById('expenseTitleInput').value.trim(),
    amount: Number(document.getElementById('expenseAmountInput').value),
    category: document.getElementById('expenseCategoryInput').value,
    paymentMethod: document.getElementById('expensePaymentInput').value,
    date: document.getElementById('expenseDateInput').value,
    notes: document.getElementById('expenseNotesInput').value.trim(),
  };

  try {
    if (id) {
      await api.updateExpense(id, payload);
      showToast('Expense updated!', 'success');
    } else {
      await api.createExpense(payload);
      showToast('Expense added!', 'success');
    }
    closeModal('expenseModal');
    // Jump month filter to match saved expense's month so user sees it right away
    const savedMonth = payload.date.slice(0, 7);
    if (savedMonth) {
      state.expenseMonth = savedMonth;
      document.getElementById('expenseMonthInput').value = savedMonth;
    }
    await loadExpenses();
  } catch (err) {
    showToast(err.message, 'error');
  }
});

document.getElementById('budgetForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const payload = {
    month: document.getElementById('budgetMonthInput').value,
    currency: document.getElementById('budgetCurrencyInput').value,
    amount: Number(document.getElementById('budgetAmountInput').value),
  };

  try {
    await api.setExpenseBudget(payload);
    closeModal('budgetModal');
    state.expenseMonth = payload.month;
    document.getElementById('expenseMonthInput').value = payload.month;
    showToast('Monthly budget saved!', 'success');
    await loadExpenses();
  } catch (err) {
    showToast(err.message, 'error');
  }
});

// ==================== UDHAR MANAGER ====================
function setUdharTypeSelection(type) {
  const safeType = type === 'borrowed' ? 'borrowed' : 'lent';
  document.getElementById('udharTypeInput').value = safeType;
  document.querySelectorAll('[data-udhar-type-btn]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.udharTypeBtn === safeType);
  });
}

document.querySelectorAll('[data-udhar-type-btn]').forEach((btn) => {
  btn.addEventListener('click', () => setUdharTypeSelection(btn.dataset.udharTypeBtn));
});

function populateUdharPeopleDatalist() {
  const dl = document.getElementById('udharPeopleDatalist');
  if (!dl) return;
  dl.innerHTML = (state.udharPeople || [])
    .map((p) => `<option value="${escapeHtml(p.personName)}"></option>`)
    .join('');
}

function getUdharStatusBadges(record) {
  const typeBadge =
    record.type === 'lent'
      ? '<span class="badge badge-lent">↗ Money I Gave</span>'
      : '<span class="badge badge-borrowed">↙ Money I Borrowed</span>';

  const statusLabels = {
    settled: '<span class="badge badge-completed">✓ Settled</span>',
    partial: '<span class="badge badge-partial">Partial</span>',
    pending: '<span class="badge badge-pending">Pending</span>',
  };

  const overdueBadge = record.isOverdue
    ? `<span class="badge badge-overdue">⚠ Overdue (${record.overdueDays}d)</span>`
    : '';

  return `${typeBadge}${overdueBadge}${statusLabels[record.status] || ''}`;
}

function renderUdharSummary() {
  const s = state.udharSummary || {
    totalReceivable: 0,
    totalPayable: 0,
    totalReceived: 0,
    totalRepaid: 0,
    netBalance: 0,
    overdueCount: 0,
    pendingCount: 0,
  };

  document.getElementById('udharKpiReceivable').textContent = formatCurrency(s.totalReceivable, 'INR');
  document.getElementById('udharKpiPayable').textContent = formatCurrency(s.totalPayable, 'INR');
  document.getElementById('udharKpiReceived').textContent = formatCurrency(s.totalReceived, 'INR');
  document.getElementById('udharKpiRepaid').textContent = formatCurrency(s.totalRepaid, 'INR');

  const netText = document.getElementById('udharNetText');
  if (s.netBalance > 0) {
    netText.textContent = `Net receivable: people owe you ${formatCurrency(s.netBalance, 'INR')} more than you owe.`;
  } else if (s.netBalance < 0) {
    netText.textContent = `Net payable: you owe ${formatCurrency(Math.abs(s.netBalance), 'INR')} more than people owe you.`;
  } else {
    netText.textContent = 'All balances are even right now.';
  }

  const overduePill = document.getElementById('udharOverduePill');
  if (s.overdueCount > 0) {
    overduePill.textContent = `⚠ ${s.overdueCount} Overdue`;
    overduePill.classList.remove('hidden');
  } else {
    overduePill.classList.add('hidden');
  }
}

function renderUdharList() {
  const container = document.getElementById('udharListContainer');
  const records = state.udharRecords || [];

  if (records.length === 0) {
    container.innerHTML = `
      <div class="surface-card empty-state">
        <h4>No udhar entries found</h4>
        <p>Click "+ Add Entry" to record money you gave or borrowed.</p>
      </div>`;
    return;
  }

  container.innerHTML = records
    .map((r) => {
      const cur = r.currency || 'INR';
      const classes = [
        'udhar-card',
        r.type === 'lent' ? 'udhar-lent' : 'udhar-borrowed',
        r.isOverdue ? 'udhar-overdue' : '',
        r.status === 'settled' ? 'udhar-settled' : '',
      ]
        .filter(Boolean)
        .join(' ');
      const progressClass =
        r.status === 'settled'
          ? 'progress-bar-fill'
          : r.isOverdue
            ? 'progress-bar-fill budget-danger'
            : 'progress-bar-fill';
      const personKey = r.personName.trim().toLowerCase();

      return `
        <article class="${classes} card-clickable" data-open-udhar-card="${escapeHtml(personKey)}" role="button" tabindex="0">
          <div class="udhar-card-top">
            <div style="min-width:0;flex:1;">
              <button type="button" class="udhar-person-btn" data-open-person="${escapeHtml(personKey)}">
                <span class="avatar-circle" style="width:36px;height:36px;font-size:0.88rem;">
                  ${escapeHtml((r.personName || 'P').charAt(0).toUpperCase())}
                </span>
                <span class="udhar-person-name">${escapeHtml(r.personName)}</span>
              </button>
              <div class="udhar-badges">${getUdharStatusBadges(r)}</div>
            </div>
            <div class="udhar-amounts">
              <div class="udhar-amount-main">${formatCurrency(r.amount, cur)}</div>
              <div class="udhar-amount-sub">
                ${r.status === 'settled' ? 'Fully settled' : `Remaining: <strong>${formatCurrency(r.remainingAmount, cur)}</strong>`}
              </div>
            </div>
          </div>

          <div class="udhar-progress-row">
            <div class="progress-bar-track">
              <div class="${progressClass}" style="width:${r.paidPercentage}%;"></div>
            </div>
            <span class="udhar-progress-label">
              ${formatCurrency(r.paidAmount, cur)} paid (${r.paidPercentage}%)
            </span>
          </div>

          <div class="udhar-meta">
            <span>Date: ${formatDisplayDate(r.date)}</span>
            <span>Due: ${r.dueDate ? formatDisplayDate(r.dueDate) : 'No due date'}</span>
            <span>${r.payments.length} ${r.payments.length === 1 ? 'payment' : 'payments'}</span>
          </div>

          ${r.notes ? `<p class="udhar-notes">${escapeHtml(r.notes)}</p>` : ''}

          <div class="udhar-actions">
            ${
              r.status !== 'settled'
                ? `<button type="button" class="btn btn-primary btn-sm" data-pay-udhar="${escapeHtml(r._id)}">+ Record Payment</button>`
                : ''
            }
            <button type="button" class="btn btn-secondary btn-sm" data-open-person="${escapeHtml(personKey)}">Details</button>
            <button type="button" class="btn btn-secondary btn-sm" data-edit-udhar="${escapeHtml(r._id)}">Edit</button>
            <button type="button" class="btn btn-danger btn-sm" data-delete-udhar="${escapeHtml(r._id)}">Delete</button>
          </div>
        </article>`;
    })
    .join('');

  bindUdharCardActions(container);
}

function renderUdharPeople() {
  const grid = document.getElementById('udharPeopleGrid');
  const search = document.getElementById('udharSearchInput').value.trim().toLowerCase();
  const typeFilter = document.getElementById('udharTypeFilter').value;
  const statusFilter = document.getElementById('udharStatusFilter').value;

  const people = (state.udharPeople || []).filter((p) => {
    if (search && !p.personName.toLowerCase().includes(search)) return false;
    if (typeFilter === 'lent' && p.totalLent <= 0) return false;
    if (typeFilter === 'borrowed' && p.totalBorrowed <= 0) return false;
    if (statusFilter === 'overdue' && p.overdueCount === 0) return false;
    if (statusFilter === 'pending' && p.pendingCount === 0) return false;
    if (statusFilter === 'settled' && p.pendingCount > 0) return false;
    return true;
  });

  if (people.length === 0) {
    grid.innerHTML = `
      <div class="surface-card empty-state" style="grid-column: 1 / -1;">
        <h4>No matching people</h4>
        <p>Add an Udhar entry to see person-wise balances here.</p>
      </div>`;
    return;
  }

  grid.innerHTML = people
    .map((p) => {
      const cur = p.currency || 'INR';
      const netLabel =
        p.netBalance > 0
          ? `Owes you ${formatCurrency(p.netBalance, cur)}`
          : p.netBalance < 0
            ? `You owe ${formatCurrency(Math.abs(p.netBalance), cur)}`
            : 'All settled';
      const netBadgeClass =
        p.netBalance > 0 ? 'badge-completed' : p.netBalance < 0 ? 'badge-borrowed' : 'badge-not_started';

      return `
        <article class="udhar-person-card ${p.overdueCount > 0 ? 'has-overdue' : ''}" data-open-person="${escapeHtml(p.key)}">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
            <div style="display:flex;align-items:center;gap:10px;min-width:0;">
              <div class="avatar-circle" style="width:42px;height:42px;">
                ${escapeHtml(p.personName.charAt(0).toUpperCase())}
              </div>
              <div style="min-width:0;">
                <div class="udhar-person-name">${escapeHtml(p.personName)}</div>
                <div style="font-size:0.78rem;color:var(--text-muted);">${p.transactionCount} ${p.transactionCount === 1 ? 'transaction' : 'transactions'}</div>
              </div>
            </div>
            ${p.overdueCount > 0 ? `<span class="badge badge-overdue">⚠ ${p.overdueCount}</span>` : ''}
          </div>
          <span class="badge ${netBadgeClass}" style="align-self:flex-start;">${netLabel}</span>
          <div class="udhar-person-stats">
            <div><span>Gave</span><strong>${formatCurrency(p.totalLent, cur)}</strong></div>
            <div><span>Received</span><strong>${formatCurrency(p.totalReceived, cur)}</strong></div>
            <div><span>Borrowed</span><strong>${formatCurrency(p.totalBorrowed, cur)}</strong></div>
            <div><span>Repaid</span><strong>${formatCurrency(p.totalRepaid, cur)}</strong></div>
          </div>
        </article>`;
    })
    .join('');

  grid.querySelectorAll('[data-open-person]').forEach((el) => {
    el.addEventListener('click', () => openUdharPersonModal(el.dataset.openPerson));
  });
}

function bindUdharCardActions(container) {
  container.querySelectorAll('[data-open-udhar-card]').forEach((card) => {
    const open = (e) => {
      if (e && e.target.closest('button, a')) return;
      openUdharPersonModal(card.dataset.openUdharCard);
    };
    card.addEventListener('click', open);
    card.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target === card) {
        e.preventDefault();
        open();
      }
    });
  });

  container.querySelectorAll('[data-pay-udhar]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const rec = findUdharRecord(btn.dataset.payUdhar);
      if (rec) openUdharPaymentModal(rec);
    });
  });

  container.querySelectorAll('[data-edit-udhar]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const rec = findUdharRecord(btn.dataset.editUdhar);
      if (rec) openUdharModal(rec);
    });
  });

  container.querySelectorAll('[data-delete-udhar]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this Udhar transaction and its payment history?')) return;
      try {
        await api.deleteUdhar(btn.dataset.deleteUdhar);
        showToast('Udhar entry deleted', 'success');
        await loadUdhar();
        if (state.activeUdharPersonKey) {
          refreshOpenPersonModal();
        }
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  container.querySelectorAll('[data-open-person]').forEach((btn) => {
    btn.addEventListener('click', () => openUdharPersonModal(btn.dataset.openPerson));
  });
}

function findUdharRecord(id) {
  const fromList = (state.udharRecords || []).find((r) => r._id === id);
  if (fromList) return fromList;
  for (const p of state.udharPeople || []) {
    const found = (p.transactions || []).find((r) => r._id === id);
    if (found) return found;
  }
  return null;
}

function renderUdharView() {
  renderUdharSummary();
  populateUdharPeopleDatalist();

  const isPeople = state.udharViewMode === 'people';
  document.getElementById('udharListContainer').classList.toggle('hidden', isPeople);
  document.getElementById('udharPeopleGrid').classList.toggle('hidden', !isPeople);
  document.querySelectorAll('[data-udhar-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.udharMode === state.udharViewMode);
  });

  if (isPeople) {
    renderUdharPeople();
  } else {
    renderUdharList();
  }
}

async function loadUdhar() {
  const search = document.getElementById('udharSearchInput').value.trim();
  const type = document.getElementById('udharTypeFilter').value;
  const status = document.getElementById('udharStatusFilter').value;

  const res = await api.getUdhar({ search, type, status });
  state.udharRecords = res.records || [];
  state.udharPeople = res.people || [];
  state.udharSummary = res.summary || null;
  renderUdharView();
}

function openUdharModal(record = null, prefillPersonName = '') {
  document.getElementById('udharModalTitle').textContent = record
    ? 'Edit Udhar Entry'
    : 'Add Udhar Entry';
  document.getElementById('udharIdInput').value = record?._id || '';
  setUdharTypeSelection(record?.type || 'lent');
  document.getElementById('udharPersonInput').value = record?.personName || prefillPersonName || '';
  document.getElementById('udharAmountInput').value = record?.amount ?? '';
  document.getElementById('udharCurrencyInput').value = record?.currency || 'INR';
  document.getElementById('udharDateInput').value = formatDateInput(record?.date);
  document.getElementById('udharDueDateInput').value = record?.dueDate
    ? formatDateInput(record.dueDate)
    : '';
  document.getElementById('udharNotesInput').value = record?.notes || '';
  openModal('udharModal');
}

function openUdharPaymentModal(record) {
  const cur = record.currency || 'INR';
  document.getElementById('udharPaymentModalTitle').textContent =
    record.type === 'lent' ? 'Record Received Payment' : 'Record Repayment';
  document.getElementById('udharPaymentRecordId').value = record._id;
  document.getElementById('udharPaymentContext').innerHTML =
    `<strong>${escapeHtml(record.personName)}</strong> • Total: ${formatCurrency(record.amount, cur)} • Paid: ${formatCurrency(record.paidAmount, cur)} • Remaining: <strong>${formatCurrency(record.remainingAmount, cur)}</strong>`;
  const amountInput = document.getElementById('udharPaymentAmountInput');
  amountInput.value = '';
  amountInput.max = String(record.remainingAmount);
  document.getElementById('udharPaymentDateInput').value = new Date().toISOString().slice(0, 10);
  document.getElementById('udharPaymentMethodInput').value = 'UPI';
  document.getElementById('udharPaymentNoteInput').value = '';
  document.getElementById('udharPayFullBtn').onclick = () => {
    amountInput.value = String(record.remainingAmount);
  };
  openModal('udharPaymentModal');
}

function refreshOpenPersonModal() {
  if (!state.activeUdharPersonKey) return;
  const modal = document.getElementById('udharPersonModal');
  if (modal.classList.contains('hidden')) return;
  const person = (state.udharPeople || []).find((p) => p.key === state.activeUdharPersonKey);
  if (!person) {
    closeModal('udharPersonModal');
    state.activeUdharPersonKey = null;
    return;
  }
  openUdharPersonModal(state.activeUdharPersonKey);
}

function openUdharPersonModal(personKey) {
  const person = (state.udharPeople || []).find((p) => p.key === personKey);
  if (!person) return;

  state.activeUdharPersonKey = personKey;
  const cur = person.currency || 'INR';
  document.getElementById('udharPersonModalTitle').textContent = person.personName;
  document.getElementById('udharPersonModalSub').textContent =
    person.netBalance > 0
      ? `Net Receivable: ${formatCurrency(person.netBalance, cur)} (${person.transactionCount} entries)`
      : person.netBalance < 0
        ? `Net Payable: ${formatCurrency(Math.abs(person.netBalance), cur)} (${person.transactionCount} entries)`
        : `All settled (${person.transactionCount} entries)`;

  const allPayments = [];
  for (const r of person.transactions) {
    for (const pay of r.payments || []) {
      allPayments.push({
        ...pay,
        recordId: r._id,
        recordType: r.type,
        currency: r.currency || cur,
      });
    }
  }
  allPayments.sort((a, b) => new Date(b.date) - new Date(a.date));

  const body = document.getElementById('udharPersonModalBody');
  body.innerHTML = `
    <div class="person-summary-grid">
      <div class="person-stat-box"><span>Total Gave</span><strong>${formatCurrency(person.totalLent, cur)}</strong></div>
      <div class="person-stat-box"><span>Received</span><strong>${formatCurrency(person.totalReceived, cur)}</strong></div>
      <div class="person-stat-box"><span>Total Borrowed</span><strong>${formatCurrency(person.totalBorrowed, cur)}</strong></div>
      <div class="person-stat-box"><span>Repaid</span><strong>${formatCurrency(person.totalRepaid, cur)}</strong></div>
    </div>

    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;">
      <h4 style="font-size:0.95rem;">Transactions</h4>
      <button type="button" class="btn btn-primary btn-sm" id="personAddUdharBtn">+ New Entry for ${escapeHtml(person.personName.split(' ')[0])}</button>
    </div>

    <div class="udhar-list" style="margin-bottom:18px;">
      ${person.transactions
        .map(
          (r) => `
        <div class="udhar-card ${r.type === 'lent' ? 'udhar-lent' : 'udhar-borrowed'} ${r.isOverdue ? 'udhar-overdue' : ''} ${r.status === 'settled' ? 'udhar-settled' : ''}" style="padding:12px 14px;">
          <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;">
            <div>
              <div class="udhar-badges" style="margin-top:0;">${getUdharStatusBadges(r)}</div>
              <div class="udhar-meta" style="margin-top:6px;">
                <span>Date: ${formatDisplayDate(r.date)}</span>
                <span>Due: ${r.dueDate ? formatDisplayDate(r.dueDate) : 'None'}</span>
              </div>
              ${r.notes ? `<div style="font-size:0.82rem;color:var(--text-secondary);margin-top:4px;">${escapeHtml(r.notes)}</div>` : ''}
            </div>
            <div class="udhar-amounts">
              <div class="udhar-amount-main" style="font-size:1.02rem;">${formatCurrency(r.amount, r.currency || cur)}</div>
              <div class="udhar-amount-sub">Paid ${formatCurrency(r.paidAmount, r.currency || cur)} • Left ${formatCurrency(r.remainingAmount, r.currency || cur)}</div>
            </div>
          </div>
          <div class="udhar-actions" style="padding-top:8px;">
            ${r.status !== 'settled' ? `<button type="button" class="btn btn-primary btn-sm" data-person-pay="${escapeHtml(r._id)}">+ Pay</button>` : ''}
            <button type="button" class="btn btn-secondary btn-sm" data-person-edit="${escapeHtml(r._id)}">Edit</button>
            <button type="button" class="btn btn-danger btn-sm" data-person-del="${escapeHtml(r._id)}">Delete</button>
          </div>
        </div>`
        )
        .join('')}
    </div>

    <h4 style="font-size:0.95rem;margin-bottom:6px;">Payment History (${allPayments.length})</h4>
    ${
      allPayments.length === 0
        ? '<p style="font-size:0.84rem;color:var(--text-muted);margin:0;">No payments recorded yet.</p>'
        : `<div class="payment-history-list">
            ${allPayments
              .map(
                (p) => `
              <div class="payment-history-item">
                <div style="min-width:0;">
                  <div style="font-weight:700;">
                    ${p.recordType === 'lent' ? 'Received' : 'Repaid'} ${formatCurrency(p.amount, p.currency)}
                    <span class="badge badge-not_started" style="margin-left:6px;">${escapeHtml(p.method || 'UPI')}</span>
                  </div>
                  <div style="font-size:0.76rem;color:var(--text-muted);">
                    ${formatDisplayDate(p.date)}${p.note ? ` • ${escapeHtml(p.note)}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  class="btn btn-danger btn-sm"
                  data-del-payment="${escapeHtml(p._id)}"
                  data-del-payment-rec="${escapeHtml(p.recordId)}"
                  title="Remove payment"
                >✕</button>
              </div>`
              )
              .join('')}
          </div>`
    }
  `;

  body.querySelector('#personAddUdharBtn').addEventListener('click', () => {
    openUdharModal(null, person.personName);
  });
  body.querySelectorAll('[data-person-pay]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const rec = findUdharRecord(btn.dataset.personPay);
      if (rec) openUdharPaymentModal(rec);
    });
  });
  body.querySelectorAll('[data-person-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const rec = findUdharRecord(btn.dataset.personEdit);
      if (rec) openUdharModal(rec);
    });
  });
  body.querySelectorAll('[data-person-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this transaction and its payment history?')) return;
      try {
        await api.deleteUdhar(btn.dataset.personDel);
        showToast('Udhar entry deleted', 'success');
        await loadUdhar();
        refreshOpenPersonModal();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
  body.querySelectorAll('[data-del-payment]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Remove this payment entry? Remaining balance will be recalculated.')) return;
      try {
        await api.deleteUdharPayment(btn.dataset.delPaymentRec, btn.dataset.delPayment);
        showToast('Payment removed', 'success');
        await loadUdhar();
        refreshOpenPersonModal();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  openModal('udharPersonModal');
}

document.getElementById('addUdharBtn').addEventListener('click', () => openUdharModal());

document.querySelectorAll('[data-udhar-kpi]').forEach((card) => {
  card.addEventListener('click', async () => {
    const action = card.dataset.udharKpi;
    document.getElementById('udharSearchInput').value = '';
    document.getElementById('udharStatusFilter').value = '';
    if (action === 'receivable') {
      document.getElementById('udharTypeFilter').value = 'lent';
      state.udharViewMode = 'list';
    } else if (action === 'payable') {
      document.getElementById('udharTypeFilter').value = 'borrowed';
      state.udharViewMode = 'list';
    } else if (action === 'received') {
      document.getElementById('udharTypeFilter').value = 'lent';
      state.udharViewMode = 'people';
    } else if (action === 'repaid') {
      document.getElementById('udharTypeFilter').value = 'borrowed';
      state.udharViewMode = 'people';
    }
    await loadUdhar().catch((e) => showToast(e.message, 'error'));
    const targetEl =
      state.udharViewMode === 'people'
        ? document.getElementById('udharPeopleGrid')
        : document.getElementById('udharListContainer');
    targetEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
});

document.querySelectorAll('[data-udhar-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.udharViewMode = btn.dataset.udharMode;
    renderUdharView();
  });
});

const debouncedLoadUdhar = debounce(() => {
  loadUdhar().catch((e) => showToast(e.message, 'error'));
});
document.getElementById('udharSearchInput').addEventListener('input', debouncedLoadUdhar);
document.getElementById('udharTypeFilter').addEventListener('change', () => {
  loadUdhar().catch((e) => showToast(e.message, 'error'));
});
document.getElementById('udharStatusFilter').addEventListener('change', () => {
  loadUdhar().catch((e) => showToast(e.message, 'error'));
});

document.getElementById('udharForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('udharIdInput').value;
  const dueVal = document.getElementById('udharDueDateInput').value;
  const payload = {
    personName: document.getElementById('udharPersonInput').value.trim(),
    type: document.getElementById('udharTypeInput').value,
    amount: Number(document.getElementById('udharAmountInput').value),
    currency: document.getElementById('udharCurrencyInput').value,
    date: document.getElementById('udharDateInput').value,
    dueDate: dueVal ? dueVal : null,
    notes: document.getElementById('udharNotesInput').value.trim(),
  };

  try {
    if (id) {
      await api.updateUdhar(id, payload);
      showToast('Udhar entry updated!', 'success');
    } else {
      await api.createUdhar(payload);
      showToast('Udhar entry added!', 'success');
    }
    closeModal('udharModal');
    await loadUdhar();
    refreshOpenPersonModal();
  } catch (err) {
    showToast(err.message, 'error');
  }
});

document.getElementById('udharPaymentForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const recordId = document.getElementById('udharPaymentRecordId').value;
  const payload = {
    amount: Number(document.getElementById('udharPaymentAmountInput').value),
    date: document.getElementById('udharPaymentDateInput').value,
    method: document.getElementById('udharPaymentMethodInput').value,
    note: document.getElementById('udharPaymentNoteInput').value.trim(),
  };

  try {
    await api.addUdharPayment(recordId, payload);
    closeModal('udharPaymentModal');
    showToast('Payment recorded!', 'success');
    await loadUdhar();
    refreshOpenPersonModal();
  } catch (err) {
    showToast(err.message, 'error');
  }
});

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
const debouncedGoalFilters = debounce(() => {
  applyGoalFilters().catch((e) => showToast(e.message, 'error'));
});
document.getElementById('goalSearchInput').addEventListener('input', debouncedGoalFilters);
['goalStatusFilter', 'goalCategoryFilter'].forEach((id) => {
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

const aiMessageInputEl = document.getElementById('aiMessageInput');
aiMessageInputEl.addEventListener('focus', () => {
  setTimeout(() => {
    syncCoachViewport();
    const msgs = document.getElementById('aiMessages');
    if (msgs) msgs.scrollTop = msgs.scrollHeight;
  }, 120);
});
aiMessageInputEl.addEventListener('blur', () => {
  setTimeout(syncCoachViewport, 120);
});

if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', syncCoachViewport);
  window.visualViewport.addEventListener('scroll', syncCoachViewport);
}
window.addEventListener('resize', syncCoachViewport);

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
