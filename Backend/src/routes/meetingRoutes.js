const express = require('express');
const {
  createMeeting,
  listMeetings,
  getMeeting,
  updateMeeting,
  deleteMeeting,
} = require('../controllers/meetingController');
const { requireAuth, requireAdmin } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);

router.post('/', createMeeting);
router.get('/', listMeetings);
router.get('/:id', getMeeting);
router.patch('/:id', updateMeeting);
router.delete('/:id', requireAdmin, deleteMeeting);

module.exports = router;
