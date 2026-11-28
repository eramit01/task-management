require('dotenv').config();
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { connectDB } = require('../config/db');
const Admin = require('../models/Admin');
const OfficeSettings = require('../models/OfficeSettings');

async function seedDatabase({ closeConnection = true } = {}) {
  if (mongoose.connection.readyState === 0) {
    await connectDB();
  }

  // 1. Ensure Super Admin exists
  const adminEmail = (process.env.DEFAULT_ADMIN_EMAIL || 'admin@company.com').toLowerCase();
  const adminPassword = process.env.DEFAULT_ADMIN_PASSWORD || 'Admin@123';
  const existingAdmin = await Admin.findOne({ email: adminEmail });
  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash(adminPassword, 12);
    await Admin.create({
      name: 'Super Admin',
      email: adminEmail,
      passwordHash,
      role: 'super_admin',
      status: 'active',
    });
    console.log(`[Seed] Created Super Admin: ${adminEmail}`);
  } else {
    console.log(`[Seed] Super Admin ready: ${adminEmail}`);
  }

  // 2. Ensure default Office Settings exist
  const existingSettings = await OfficeSettings.findOne();
  if (!existingSettings) {
    await OfficeSettings.create({
      officeName: 'Main Office',
      location: {
        latitude: 0,
        longitude: 0,
        allowedRadiusMeters: 100,
      },
      allowedPublicIPs: [],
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
    console.log('[Seed] Created default OfficeSettings');
  } else {
    console.log('[Seed] OfficeSettings ready');
  }

  if (closeConnection) {
    await mongoose.connection.close();
    console.log('[Seed] Done.');
  }
}

if (require.main === module) {
  seedDatabase({ closeConnection: true }).catch((err) => {
    console.error('[Seed] Failed:', err);
    process.exit(1);
  });
}

module.exports = { seedDatabase };
