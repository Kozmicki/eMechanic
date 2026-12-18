const router = require('express').Router();
const controller = require('../controllers/records');
const { requireAdmin } = require('../middleware/auth');

router.get('/', controller.list);
router.post('/', controller.create);
router.put('/:id', requireAdmin, controller.update);
router.delete('/:id', requireAdmin, controller.remove);
module.exports = router;
