const express = require('express');
const {
  punchIn,
  punchOut,
  getTodayAttendance,
  getMyAttendance,
} = require('../controllers/attendanceController');
const { requireAuth, requireEmployee } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth, requireEmployee);

router.post('/punch-in', punchIn);
router.post('/punch-out', punchOut);
router.get('/today', getTodayAttendance);
router.get('/my', getMyAttendance);

module.exports = router;
