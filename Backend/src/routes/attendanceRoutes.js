const express = require('express');
const {
  punchIn,
  punchOut,
  getTodayAttendance,
  getMyAttendance,
  getEmployeeDashboardBundle,
} = require('../controllers/attendanceController');
const { requireAuth, requireEmployee } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth, requireEmployee);

router.post('/punch-in', punchIn);
router.post('/punch-out', punchOut);
router.get('/today', getTodayAttendance);
router.get('/my', getMyAttendance);
router.get('/dashboard-bundle', getEmployeeDashboardBundle);

module.exports = router;
