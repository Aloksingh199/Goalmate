const chartInstances = {};

function destroyChart(id) {
  if (chartInstances[id]) {
    chartInstances[id].destroy();
    delete chartInstances[id];
  }
}

export function renderOverviewWeeklyChart(canvas, weekly) {
  if (!canvas || !window.Chart || !weekly) return;
  destroyChart('overviewWeekly');

  chartInstances.overviewWeekly = new window.Chart(canvas, {
    type: 'bar',
    data: {
      labels: weekly.labels,
      datasets: [
        {
          label: 'Completed Tasks',
          data: weekly.completed,
          backgroundColor: 'rgba(99, 102, 241, 0.85)',
          borderRadius: 8,
          maxBarThickness: 28,
        },
        {
          label: 'Scheduled Tasks',
          data: weekly.scheduled,
          backgroundColor: 'rgba(203, 213, 225, 0.7)',
          borderRadius: 8,
          maxBarThickness: 28,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'bottom' },
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: { precision: 0 },
          grid: { color: '#f1f5f9' },
        },
        x: {
          grid: { display: false },
        },
      },
    },
  });
}

export function renderAnalyticsWeeklyChart(canvas, weekly) {
  if (!canvas || !window.Chart || !weekly) return;
  destroyChart('analyticsWeekly');

  chartInstances.analyticsWeekly = new window.Chart(canvas, {
    type: 'bar',
    data: {
      labels: weekly.labels,
      datasets: [
        {
          label: 'Completed',
          data: weekly.completed,
          backgroundColor: '#10b981',
          borderRadius: 8,
        },
        {
          label: 'Scheduled',
          data: weekly.scheduled,
          backgroundColor: '#818cf8',
          borderRadius: 8,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: 'bottom' } },
      scales: {
        y: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: '#f1f5f9' } },
        x: { grid: { display: false } },
      },
    },
  });
}

export function renderAnalyticsMonthlyChart(canvas, monthly) {
  if (!canvas || !window.Chart || !monthly) return;
  destroyChart('analyticsMonthly');

  chartInstances.analyticsMonthly = new window.Chart(canvas, {
    type: 'line',
    data: {
      labels: monthly.labels,
      datasets: [
        {
          label: 'Completion Rate (%)',
          data: monthly.completionRates,
          borderColor: '#ec4899',
          backgroundColor: 'rgba(236, 72, 153, 0.16)',
          fill: true,
          tension: 0.35,
          pointRadius: 5,
          pointBackgroundColor: '#ec4899',
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: 'bottom' } },
      scales: {
        y: {
          beginAtZero: true,
          max: 100,
          ticks: { callback: (val) => `${val}%` },
          grid: { color: '#f1f5f9' },
        },
        x: { grid: { display: false } },
      },
    },
  });
}

export function renderAnalyticsCategoryChart(canvas, categoryBreakdown) {
  if (!canvas || !window.Chart) return;
  destroyChart('analyticsCategory');

  const hasData = Array.isArray(categoryBreakdown) && categoryBreakdown.length > 0;
  const labels = hasData ? categoryBreakdown.map((c) => c.category) : ['No Goals Yet'];
  const data = hasData ? categoryBreakdown.map((c) => c.avgProgress) : [0];
  const palette = [
    '#6366f1',
    '#ec4899',
    '#10b981',
    '#f59e0b',
    '#06b6d4',
    '#8b5cf6',
    '#f43f5e',
    '#64748b',
  ];

  chartInstances.analyticsCategory = new window.Chart(canvas, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [
        {
          label: 'Average Progress (%)',
          data,
          backgroundColor: hasData ? palette.slice(0, labels.length) : ['#e2e8f0'],
          borderWidth: 0,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'bottom' },
      },
      cutout: '62%',
    },
  });
}

export function renderExpenseCategoryChart(canvas, categoryBreakdown, currencySymbol = '₹') {
  if (!canvas || !window.Chart) return;
  destroyChart('expenseCategory');

  const hasData = Array.isArray(categoryBreakdown) && categoryBreakdown.length > 0;
  const labels = hasData ? categoryBreakdown.map((c) => c.category) : ['No Expenses Yet'];
  const data = hasData ? categoryBreakdown.map((c) => c.total) : [1];
  const palette = [
    '#6366f1',
    '#ec4899',
    '#10b981',
    '#f59e0b',
    '#06b6d4',
    '#8b5cf6',
    '#f43f5e',
    '#14b8a6',
    '#f97316',
    '#64748b',
  ];

  chartInstances.expenseCategory = new window.Chart(canvas, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [
        {
          label: 'Spent',
          data,
          backgroundColor: hasData ? palette.slice(0, labels.length) : ['#e2e8f0'],
          borderWidth: 0,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'bottom' },
        tooltip: {
          callbacks: {
            label: (ctx) =>
              hasData
                ? `${ctx.label}: ${currencySymbol}${Number(ctx.raw).toLocaleString()}`
                : 'No expenses recorded',
          },
        },
      },
      cutout: '62%',
    },
  });
}

export function renderExpenseTrendChart(canvas, monthlyTrend, currencySymbol = '₹') {
  if (!canvas || !window.Chart || !monthlyTrend) return;
  destroyChart('expenseTrend');

  chartInstances.expenseTrend = new window.Chart(canvas, {
    type: 'bar',
    data: {
      labels: monthlyTrend.labels,
      datasets: [
        {
          label: `Total Spent (${currencySymbol})`,
          data: monthlyTrend.totals,
          backgroundColor: 'rgba(99, 102, 241, 0.85)',
          borderRadius: 8,
          maxBarThickness: 36,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'bottom' },
        tooltip: {
          callbacks: {
            label: (ctx) => `${currencySymbol}${Number(ctx.raw).toLocaleString()}`,
          },
        },
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: {
            callback: (val) => `${currencySymbol}${Number(val).toLocaleString()}`,
          },
          grid: { color: '#f1f5f9' },
        },
        x: { grid: { display: false } },
      },
    },
  });
}
