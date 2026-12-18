const router = require('express').Router();
const { requireAdmin } = require('../middleware/auth');
const controller = require('../controllers/transfers');

router.use(requireAdmin);
router.get('/:type/:id', controller.preview);
router.post('/:type/:id', controller.transfer);
module.exports = router;
