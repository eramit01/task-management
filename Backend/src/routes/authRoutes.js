const express = require('express');
const { employeeLogin, adminLogin, logout, getMe } = require('../controllers/authController');
const { requireAuth } = require('../middleware/auth');
const { authRateLimiter } = require('../middleware/rateLimiter');

const router = express.Router();

router.post('/employee-login', authRateLimiter, employeeLogin);
router.post('/admin-login', authRateLimiter, adminLogin);
router.post('/logout', logout);
router.get('/me', requireAuth, getMe);

module.exports = router;
