const mongoose = require('mongoose');

const taskEntrySchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ['completed', 'in_progress', 'pending'],
      default: 'in_progress',
    },
    timeSpentMinutes: {
      type: Number,
      default: 0,
      min: 0,
    },
    remarks: {
      type: String,
      trim: true,
      default: '',
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const dailyReportSchema = new mongoose.Schema(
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
    workDate: {
      type: String, // YYYY-MM-DD
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    tasks: {
      type: [taskEntrySchema],
      default: [],
    },
    submissionStatus: {
      type: String,
      enum: ['draft', 'submitted'],
      default: 'draft',
    },
    submittedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'daily_reports',
  }
);

dailyReportSchema.index({ employeeId: 1, workDate: 1 }, { unique: true });
dailyReportSchema.index({ workDate: 1 });
dailyReportSchema.index({ submissionStatus: 1 });

module.exports = mongoose.model('DailyReport', dailyReportSchema);
