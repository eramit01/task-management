const OfficeSettings = require('../models/OfficeSettings');

let cachedSettings = null;
let cacheExpiresAt = 0;
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

function invalidateOfficeSettingsCache() {
  cachedSettings = null;
  cacheExpiresAt = 0;
}

async function getOfficeSettingsDoc({ fresh = false } = {}) {
  const now = Date.now();
  if (!fresh && cachedSettings && now < cacheExpiresAt) {
    return cachedSettings;
  }

  let settings = await OfficeSettings.findOne();
  if (!settings) {
    settings = await OfficeSettings.create({
      officeName: 'Main Office',
      location: {
        latitude: 19.076,
        longitude: 72.8777,
        allowedRadiusMeters: 100,
      },
      allowedPublicIPs: ['127.0.0.1', '::1'],
      ipVerificationEnabled: false,
      gpsVerificationEnabled: false,
      officeStartTime: '10:00',
      officeCloseTime: '18:00',
      lateThresholdTime: '10:15',
      workingDays: [1, 2, 3, 4, 5, 6],
      timezone: process.env.TIMEZONE || 'Asia/Kolkata',
      dailyReportDeadline: 'end_of_day',
      publicHolidays: [],
    });
  }

  cachedSettings = settings;
  cacheExpiresAt = now + CACHE_TTL_MS;
  return settings;
}

module.exports = { getOfficeSettingsDoc, invalidateOfficeSettingsCache };
