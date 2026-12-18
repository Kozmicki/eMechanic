const router = require('express').Router();
const controller = require('../controllers/users');
const { requireAdmin } = require('../middleware/auth');

router.use(requireAdmin);
router.get('/', controller.list);
router.post('/', controller.create);
router.put('/:id/password', controller.resetPassword);
router.delete('/:id', controller.remove);
module.exports = router;
