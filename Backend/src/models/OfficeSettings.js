const mongoose = require('mongoose');

const publicHolidaySchema = new mongoose.Schema(
  {
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    name: { type: String, required: true, trim: true },
  },
  { _id: false }
);

const officeSettingsSchema = new mongoose.Schema(
  {
    officeName: {
      type: String,
      default: 'Main Office',
      trim: true,
    },
    location: {
      latitude: { type: Number, default: 19.076 },
      longitude: { type: Number, default: 72.8777 },
      allowedRadiusMeters: { type: Number, default: 100, min: 10, max: 50000 },
    },
    allowedPublicIPs: {
      type: [String],
      default: ['127.0.0.1', '::1'],
    },
    ipVerificationEnabled: {
      type: Boolean,
      default: false,
    },
    gpsVerificationEnabled: {
      type: Boolean,
      default: false,
    },
    officeStartTime: {
      type: String,
      default: '10:00',
    },
    officeCloseTime: {
      type: String,
      default: '18:00',
    },
    lateThresholdTime: {
      type: String,
      default: '10:15',
    },
    workingDays: {
      type: [Number], // 0=Sun, 1=Mon ... 6=Sat
      default: [1, 2, 3, 4, 5, 6],
    },
    timezone: {
      type: String,
      default: 'Asia/Kolkata',
    },
    dailyReportDeadline: {
      type: String,
      enum: ['before_punch_out', 'end_of_day'],
      default: 'end_of_day',
    },
    publicHolidays: {
      type: [publicHolidaySchema],
      default: [],
    },
    telegramNotifications: {
      enabled: { type: Boolean, default: false },
      botToken: { type: String, trim: true, default: '' },
      chatId: { type: String, trim: true, default: '' },
    },
    webPush: {
      vapidPublicKey: { type: String, default: '' },
      vapidPrivateKey: { type: String, default: '' },
      subscriptions: {
        type: [
          {
            endpoint: { type: String, required: true },
            keys: {
              p256dh: { type: String, required: true },
              auth: { type: String, required: true },
            },
            createdAt: { type: Date, default: Date.now },
          },
        ],
        default: [],
      },
    },
  },
  {
    timestamps: true,
    collection: 'office_settings',
  }
);

module.exports = mongoose.model('OfficeSettings', officeSettingsSchema);
