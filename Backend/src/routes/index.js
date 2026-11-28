const express = require('express');
const mongoose = require('mongoose');
const authRoutes = require('./authRoutes');
const attendanceRoutes = require('./attendanceRoutes');
const reportRoutes = require('./reportRoutes');
const meetingRoutes = require('./meetingRoutes');
const adminRoutes = require('./adminRoutes');
const { requireAuth } = require('../middleware/auth');
const { listEmployeeDirectory } = require('../controllers/employeeController');

const router = express.Router();

router.get('/health', (req, res) => {
  res.json({
    success: true,
    status: 'ok',
    dbState: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    timestamp: new Date().toISOString(),
  });
});

router.use('/auth', authRoutes);
router.use('/attendance', attendanceRoutes);
router.use('/reports', reportRoutes);
router.use('/meetings', meetingRoutes);
router.get('/employees/directory', requireAuth, listEmployeeDirectory);
router.use('/admin', adminRoutes);

module.exports = router;
