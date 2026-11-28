const express = require('express');
const { login, me, register } = require('../controllers/authController');
const { requireAuth } = require('../middleware/auth');
const requireDatabase = require('../middleware/requireDatabase');

const router = express.Router();

router.use(requireDatabase);
router.post('/register', register);
router.post('/login', login);
router.get('/me', requireAuth, me);

module.exports = router;
