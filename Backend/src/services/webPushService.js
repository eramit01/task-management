const webpush = require('web-push');
const { getOfficeSettingsDoc, invalidateOfficeSettingsCache } = require('./settingsService');
const { formatReadableTime, formatDurationMinutes } = require('../utils/dateUtils');

async function ensureVapidKeys() {
  const settings = await getOfficeSettingsDoc({ fresh: true });
  if (!settings.webPush?.vapidPublicKey || !settings.webPush?.vapidPrivateKey) {
    const keys = webpush.generateVAPIDKeys();
    settings.webPush = {
      vapidPublicKey: keys.publicKey,
      vapidPrivateKey: keys.privateKey,
      subscriptions: settings.webPush?.subscriptions || [],
    };
    await settings.save();
    invalidateOfficeSettingsCache();
  }
  return settings;
}

async function saveAdminSubscription(subscription) {
  if (!subscription || !subscription.endpoint || !subscription.keys?.p256dh || !subscription.keys?.auth) {
    throw new Error('Invalid push subscription object.');
  }
  const settings = await ensureVapidKeys();
  const list = settings.webPush.subscriptions || [];
  const existsIdx = list.findIndex((s) => s.endpoint === subscription.endpoint);
  if (existsIdx >= 0) {
    list[existsIdx].keys = subscription.keys;
  } else {
    list.push({
      endpoint: subscription.endpoint,
      keys: subscription.keys,
      createdAt: new Date(),
    });
  }
  settings.webPush.subscriptions = list;
  await settings.save();
  invalidateOfficeSettingsCache();
  return list.length;
}

async function sendWebPushToAllAdmins(settings, payloadObj) {
  const wp = settings?.webPush;
  if (!wp?.vapidPublicKey || !wp?.vapidPrivateKey || !wp?.subscriptions?.length) {
    return { sent: 0, removed: 0 };
  }

  webpush.setVapidDetails(
    `mailto:${process.env.DEFAULT_ADMIN_EMAIL || 'admin@company.com'}`,
    wp.vapidPublicKey,
    wp.vapidPrivateKey
  );

  const payload = JSON.stringify(payloadObj);
  const expiredEndpoints = [];
  let sent = 0;

  await Promise.all(
    wp.subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: sub.keys },
          payload,
          { TTL: 3600, urgency: 'high' }
        );
        sent += 1;
      } catch (err) {
        if (err.statusCode === 404 || err.statusCode === 410) {
          expiredEndpoints.push(sub.endpoint);
        } else {
          console.error('[WebPush] Send error:', err.message);
        }
      }
    })
  );

  if (expiredEndpoints.length > 0) {
    try {
      const fresh = await getOfficeSettingsDoc({ fresh: true });
      fresh.webPush.subscriptions = (fresh.webPush.subscriptions || []).filter(
        (s) => !expiredEndpoints.includes(s.endpoint)
      );
      await fresh.save();
      invalidateOfficeSettingsCache();
    } catch {
      // ignore cleanup errors
    }
  }

  return { sent, removed: expiredEndpoints.length };
}

function notifyWebPushPunchIn({ settings, user, record, tz }) {
  const timeStr = formatReadableTime(record.punchIn?.timestamp, tz);
  const body = `${user.name} (${user.employeeNumber}) punched in at ${timeStr}${record.isLate ? ' • Late Arrival' : ''}`;
  sendWebPushToAllAdmins(settings, {
    title: 'Punch In – TaskPulse',
    body,
    url: '/admin/dashboard.html',
  }).catch((err) => console.error('[WebPush] Punch In error:', err.message));
}

function notifyWebPushPunchOut({ settings, user, record, tz }) {
  const timeStr = formatReadableTime(record.punchOut?.timestamp, tz);
  const duration = formatDurationMinutes(record.totalWorkingMinutes);
  let body = `${user.name} (${user.employeeNumber}) punched out at ${timeStr} • Worked: ${duration}`;
  if (record.earlyPunchOut?.isEarly) {
    body += ` • Early Out: ${record.earlyPunchOut.reason}`;
  }
  sendWebPushToAllAdmins(settings, {
    title: 'Punch Out – TaskPulse',
    body,
    url: '/admin/dashboard.html',
  }).catch((err) => console.error('[WebPush] Punch Out error:', err.message));
}

module.exports = {
  ensureVapidKeys,
  saveAdminSubscription,
  sendWebPushToAllAdmins,
  notifyWebPushPunchIn,
  notifyWebPushPunchOut,
};
