const mongoose = require('mongoose');

const punchLocationSchema = new mongoose.Schema(
  {
    latitude: { type: Number, default: null },
    longitude: { type: Number, default: null },
    accuracy: { type: Number, default: null },
    distanceMeters: { type: Number, default: null },
  },
  { _id: false }
);

const punchVerificationSchema = new mongoose.Schema(
  {
    ipVerified: { type: Boolean, default: false },
    gpsVerified: { type: Boolean, default: false },
    ipCheckEnabled: { type: Boolean, default: true },
    gpsCheckEnabled: { type: Boolean, default: true },
    status: {
      type: String,
      enum: ['verified', 'bypassed', 'corrected', 'failed'],
      default: 'verified',
    },
  },
  { _id: false }
);

const punchRecordSchema = new mongoose.Schema(
  {
    timestamp: { type: Date, default: null },
    ipAddress: { type: String, default: null },
    location: { type: punchLocationSchema, default: null },
    verification: { type: punchVerificationSchema, default: null },
  },
  { _id: false }
);

const correctionEntrySchema = new mongoose.Schema(
  {
    correctedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true },
    correctedByName: { type: String, default: 'Super Admin' },
    reason: { type: String, required: true, trim: true },
    previousState: { type: mongoose.Schema.Types.Mixed },
    newState: { type: mongoose.Schema.Types.Mixed },
    correctedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const attendanceSchema = new mongoose.Schema(
  {
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Employee',
      required: true,
    },
    employeeNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    date: {
      type: String, // YYYY-MM-DD in configured timezone
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    punchIn: {
      type: punchRecordSchema,
      default: () => ({}),
    },
    punchOut: {
      type: punchRecordSchema,
      default: () => ({}),
    },
    totalWorkingMinutes: {
      type: Number,
      default: 0,
      min: 0,
    },
    isLate: {
      type: Boolean,
      default: false,
    },
    earlyPunchOut: {
      isEarly: { type: Boolean, default: false },
      requiredMinutes: { type: Number, default: 0 },
      workedMinutes: { type: Number, default: 0 },
      reason: { type: String, trim: true, default: '' },
    },
    status: {
      type: String,
      enum: ['present', 'working', 'completed', 'incomplete', 'absent', 'corrected'],
      default: 'working',
    },
    correctionHistory: {
      type: [correctionEntrySchema],
      default: [],
    },
  },
  {
    timestamps: true,
    collection: 'attendance',
  }
);

attendanceSchema.index({ employeeId: 1, date: 1 }, { unique: true });
attendanceSchema.index({ date: 1 });
attendanceSchema.index({ status: 1 });

module.exports = mongoose.model('Attendance', attendanceSchema);
