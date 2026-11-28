const mongoose = require('mongoose');

const employeeSchema = new mongoose.Schema(
  {
    employeeNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    department: {
      type: String,
      trim: true,
      default: '',
    },
    designation: {
      type: String,
      trim: true,
      default: '',
    },
    joiningDate: {
      type: Date,
      default: Date.now,
    },
    contactNumber: {
      type: String,
      trim: true,
      default: '',
    },
    requiredWorkingHours: {
      type: Number,
      default: 8,
      min: 0.5,
      max: 24,
    },
    role: {
      type: String,
      enum: ['employee'],
      default: 'employee',
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
    },
  },
  {
    timestamps: true,
    collection: 'employees',
  }
);

employeeSchema.index({ status: 1 });

module.exports = mongoose.model('Employee', employeeSchema);
