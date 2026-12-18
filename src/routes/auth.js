const router = require('express').Router();
const { rateLimit } = require('express-rate-limit');
const controller = require('../controllers/auth');
const { requireUser } = require('../middleware/auth');

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { message: 'Previše pokušaja prijave. Pokušajte ponovno za 15 minuta.' }
});
router.post('/login', loginLimiter, controller.login);
router.get('/me', requireUser, controller.me);
router.post('/logout', requireUser, controller.logout);
module.exports = router;
