const express = require('express');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const {
  createEmployee,
  listEmployees,
  getEmployee,
  updateEmployee,
  updateEmployeeStatus,
} = require('../controllers/employeeController');
const {
  adminListAttendance,
  adminGetAttendance,
  adminCorrectAttendance,
} = require('../controllers/attendanceController');
const {
  adminListReports,
  adminGetReport,
} = require('../controllers/reportController');
const {
  getDashboardSummary,
  getDashboardActivity,
  getAdminDashboardBundle,
  getEmployeeDailyActivity,
  getAttendanceReport,
  getWorkReport,
  exportReport,
  getOfficeSettings,
  updateOfficeSettings,
  testTelegramAlert,
  getPushVapidKey,
  subscribeAdminPush,
  testAdminPush,
  getAuditLogs,
} = require('../controllers/adminDashboardController');

const router = express.Router();

router.use(requireAuth, requireAdmin);

// Dashboard
router.get('/dashboard/bundle', getAdminDashboardBundle);
router.get('/dashboard/summary', getDashboardSummary);
router.get('/dashboard/activity', getDashboardActivity);
router.get('/dashboard/employee-activity', getEmployeeDailyActivity);

// Employees
router.post('/employees', createEmployee);
router.get('/employees', listEmployees);
router.get('/employees/:id', getEmployee);
router.patch('/employees/:id', updateEmployee);
router.patch('/employees/:id/status', updateEmployeeStatus);

// Attendance
router.get('/attendance', adminListAttendance);
router.get('/attendance/:id', adminGetAttendance);
router.patch('/attendance/:id/correct', adminCorrectAttendance);

// Reports & Exports (static paths before :id)
router.get('/reports/attendance', getAttendanceReport);
router.get('/reports/work', getWorkReport);
router.get('/reports/export', exportReport);
router.get('/reports', adminListReports);
router.get('/reports/:id', adminGetReport);

// Office Settings, Push & Audit Logs
router.get('/settings/office', getOfficeSettings);
router.patch('/settings/office', updateOfficeSettings);
router.post('/settings/telegram-test', testTelegramAlert);
router.get('/push/vapid-public-key', getPushVapidKey);
router.post('/push/subscribe', subscribeAdminPush);
router.post('/push/test', testAdminPush);
router.get('/audit-logs', getAuditLogs);

module.exports = router;
