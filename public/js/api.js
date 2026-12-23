async function apiRequest(endpoint, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  const response = await fetch(endpoint, {
    ...options,
    headers,
    credentials: 'same-origin',
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const firstDetail = Array.isArray(data.details) ? data.details[0]?.message : '';
    const message = firstDetail || data.error || `Request failed (${response.status})`;
    const error = new Error(message);
    error.status = response.status;
    error.code = data.code;
    error.details = data.details;
    throw error;
  }

  return data;
}

export const api = {
  getAuthMe: () => apiRequest('/api/auth/me'),
  login: (body) => apiRequest('/api/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  register: (body) =>
    apiRequest('/api/auth/register', { method: 'POST', body: JSON.stringify(body) }),
  logout: () => apiRequest('/api/auth/logout', { method: 'POST' }),
  changePassword: (body) =>
    apiRequest('/api/auth/change-password', { method: 'POST', body: JSON.stringify(body) }),

  getDashboard: () => apiRequest('/api/dashboard'),

  getProfile: () => apiRequest('/api/users/me'),
  updateProfile: (body) => apiRequest('/api/users/me', { method: 'PUT', body: JSON.stringify(body) }),
  deleteProfile: () => apiRequest('/api/users/me', { method: 'DELETE' }),

  getGoals: (params = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null)
    ).toString();
    return apiRequest(`/api/goals${qs ? `?${qs}` : ''}`);
  },
  createGoal: (body) => apiRequest('/api/goals', { method: 'POST', body: JSON.stringify(body) }),
  updateGoal: (id, body) =>
    apiRequest(`/api/goals/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteGoal: (id) => apiRequest(`/api/goals/${id}`, { method: 'DELETE' }),

  getTasks: (params = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null)
    ).toString();
    return apiRequest(`/api/tasks${qs ? `?${qs}` : ''}`);
  },
  createTask: (body) => apiRequest('/api/tasks', { method: 'POST', body: JSON.stringify(body) }),
  updateTask: (id, body) =>
    apiRequest(`/api/tasks/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  toggleTask: (id) => apiRequest(`/api/tasks/${id}/toggle`, { method: 'PATCH' }),
  deleteTask: (id) => apiRequest(`/api/tasks/${id}`, { method: 'DELETE' }),

  getProgress: () => apiRequest('/api/progress'),

  getExpenses: (params = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null)
    ).toString();
    return apiRequest(`/api/expenses${qs ? `?${qs}` : ''}`);
  },
  createExpense: (body) =>
    apiRequest('/api/expenses', { method: 'POST', body: JSON.stringify(body) }),
  updateExpense: (id, body) =>
    apiRequest(`/api/expenses/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteExpense: (id) => apiRequest(`/api/expenses/${id}`, { method: 'DELETE' }),
  setExpenseBudget: (body) =>
    apiRequest('/api/expenses/budget', { method: 'PUT', body: JSON.stringify(body) }),

  getUdhar: (params = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null)
    ).toString();
    return apiRequest(`/api/udhar${qs ? `?${qs}` : ''}`);
  },
  createUdhar: (body) => apiRequest('/api/udhar', { method: 'POST', body: JSON.stringify(body) }),
  updateUdhar: (id, body) =>
    apiRequest(`/api/udhar/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteUdhar: (id) => apiRequest(`/api/udhar/${id}`, { method: 'DELETE' }),
  addUdharPayment: (id, body) =>
    apiRequest(`/api/udhar/${id}/payments`, { method: 'POST', body: JSON.stringify(body) }),
  deleteUdharPayment: (id, paymentId) =>
    apiRequest(`/api/udhar/${id}/payments/${paymentId}`, { method: 'DELETE' }),

  getReminders: () => apiRequest('/api/reminders'),
  createReminder: (body) =>
    apiRequest('/api/reminders', { method: 'POST', body: JSON.stringify(body) }),
  updateReminder: (id, body) =>
    apiRequest(`/api/reminders/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  toggleReminder: (id) => apiRequest(`/api/reminders/${id}/toggle`, { method: 'PATCH' }),
  markReminderNotified: (id) => apiRequest(`/api/reminders/${id}/notified`, { method: 'PATCH' }),
  deleteReminder: (id) => apiRequest(`/api/reminders/${id}`, { method: 'DELETE' }),

  getQuote: (refresh = false, current = '') => {
    const qs = refresh ? `?refresh=true&current=${encodeURIComponent(current)}` : '';
    return apiRequest(`/api/ai/quote${qs}`);
  },
  getChatHistory: () => apiRequest('/api/ai/history'),
  clearChatHistory: () => apiRequest('/api/ai/history', { method: 'DELETE' }),
  motivate: (message) =>
    apiRequest('/api/ai/motivate', { method: 'POST', body: JSON.stringify({ message }) }),
};
