const { formatReadableTime, formatDurationMinutes } = require('../utils/dateUtils');

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function getTelegramCreds(settings) {
  const cfg = settings?.telegramNotifications || {};
  const enabled = Boolean(cfg.enabled || (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID));
  const botToken = (cfg.botToken || process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (cfg.chatId || process.env.TELEGRAM_CHAT_ID || '').trim();
  return { enabled, botToken, chatId };
}

async function sendTelegramMessage({ botToken, chatId, text }) {
  if (!botToken || !chatId) {
    throw new Error('Telegram Bot Token and Chat ID are required.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
      signal: controller.signal,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new Error(data.description || `Telegram API error (${res.status})`);
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

function fireAndForget(settings, text) {
  const { enabled, botToken, chatId } = getTelegramCreds(settings);
  if (!enabled || !botToken || !chatId) return;

  sendTelegramMessage({ botToken, chatId, text }).catch((err) => {
    console.error('[Telegram] Notification failed:', err.message);
  });
}

function notifyPunchIn({ settings, user, record, tz }) {
  const timeStr = formatReadableTime(record.punchIn?.timestamp, tz);
  const lines = [
    `<b>🟢 Punch In</b>`,
    `<b>Employee:</b> ${escapeHtml(user.name)} (${escapeHtml(user.employeeNumber)})`,
    `<b>Time:</b> ${escapeHtml(timeStr)} • ${escapeHtml(record.date)}`,
  ];
  if (record.isLate) {
    lines.push(`<b>Status:</b> ⚠️ Late Arrival`);
  }
  fireAndForget(settings, lines.join('\n'));
}

function notifyPunchOut({ settings, user, record, tz }) {
  const timeStr = formatReadableTime(record.punchOut?.timestamp, tz);
  const duration = formatDurationMinutes(record.totalWorkingMinutes);
  const lines = [
    `<b>🟠 Punch Out</b>`,
    `<b>Employee:</b> ${escapeHtml(user.name)} (${escapeHtml(user.employeeNumber)})`,
    `<b>Time:</b> ${escapeHtml(timeStr)} • ${escapeHtml(record.date)}`,
    `<b>Worked:</b> ${escapeHtml(duration)}`,
  ];
  if (record.earlyPunchOut?.isEarly) {
    lines.push(`<b>⚠️ Early Out Reason:</b> ${escapeHtml(record.earlyPunchOut.reason)}`);
  }
  fireAndForget(settings, lines.join('\n'));
}

module.exports = {
  sendTelegramMessage,
  notifyPunchIn,
  notifyPunchOut,
};
