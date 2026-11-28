const express = require('express');
const {
  createOrSaveReport,
  getMyReports,
  getMyReportByDate,
  updateReport,
} = require('../controllers/reportController');
const { requireAuth, requireEmployee } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);

router.post('/', requireEmployee, createOrSaveReport);
router.get('/my', requireEmployee, getMyReports);
router.get('/my/:date', requireEmployee, getMyReportByDate);
router.patch('/:id', updateReport);

module.exports = router;
