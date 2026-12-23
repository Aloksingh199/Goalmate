export function isNotificationSupported() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getNotificationPermission() {
  if (!isNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

export async function requestNotificationPermission() {
  if (!isNotificationSupported()) return 'unsupported';
  return Notification.requestPermission();
}

export function showBrowserNotification(title, body, tag = 'goalmate-reminder') {
  if (!isNotificationSupported() || Notification.permission !== 'granted') {
    return false;
  }
  const notification = new Notification(title, {
    body,
    tag,
    icon: '/images/goalmate-icon.png',
  });
  notification.onclick = () => {
    window.focus();
    notification.close();
  };
  return true;
}

function toScheduledDateTime(reminder) {
  const d = new Date(reminder.reminderDate);
  const [hours, mins] = String(reminder.reminderTime || '09:00')
    .split(':')
    .map((n) => Number(n));
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hours, mins, 0, 0);
}

/**
 * Checks active reminders every 15 seconds and fires browser notifications
 * when the scheduled local date/time is reached (within a 5-minute window).
 */
export function startReminderScheduler({ getReminders, onNotify }) {
  const triggeredIds = new Set();

  async function checkDueReminders() {
    const reminders = getReminders() || [];
    const now = new Date();
    const fiveMinutesMs = 5 * 60 * 1000;

    for (const reminder of reminders) {
      if (!reminder.isActive) continue;
      if (triggeredIds.has(reminder._id)) continue;

      const scheduled = toScheduledDateTime(reminder);
      const diff = now.getTime() - scheduled.getTime();
      const alreadyNotified =
        reminder.lastNotifiedAt &&
        new Date(reminder.lastNotifiedAt).getTime() >= scheduled.getTime();

      if (!alreadyNotified && diff >= 0 && diff <= fiveMinutesMs) {
        triggeredIds.add(reminder._id);
        showBrowserNotification(`GoalMate: ${reminder.title}`, reminder.message, reminder._id);
        if (onNotify) {
          await onNotify(reminder);
        }
      }
    }
  }

  checkDueReminders();
  const intervalId = setInterval(checkDueReminders, 15000);
  return () => clearInterval(intervalId);
}
