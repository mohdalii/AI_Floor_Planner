const express = require('express');
const plans = require('../controllers/planController');
const { requireAuth } = require('../middleware/auth');
const requireDatabase = require('../middleware/requireDatabase');

const router = express.Router();

// generating, editing, exporting and costing work without an account
router.post('/generate', plans.generate);
router.post('/rebuild', plans.rebuild);
router.post('/export/:format', plans.exportPlan);
router.post('/estimate', plans.estimate);

// saved plans need the database and a logged-in user
router.use(requireDatabase, requireAuth);
router.get('/', plans.list);
router.post('/', plans.create);
router.get('/:id', plans.show);
router.patch('/:id', plans.update);
router.delete('/:id', plans.remove);

module.exports = router;
