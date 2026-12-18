const express = require('express');
const path = require('node:path');
const session = require('express-session');
const { MongoStore } = require('connect-mongo');
const mongoose = require('mongoose');
const clientRoutes = require('./routes/clients');
const articleRoutes = require('./routes/articles');
const recordRoutes = require('./routes/records');
const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const transferRoutes = require('./routes/transfers');
const searchController = require('./controllers/search');
const { currentUser, requireUser } = require('./middleware/auth');
const errorHandler = require('./middleware/errorHandler');

function createApp({ sessionSecret, cookieSecure = false, trustProxy = false }) {
  const app = express();
  app.disable('x-powered-by');
  if (trustProxy) app.set('trust proxy', 1);
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use(express.json({ limit: '100kb' }));
  app.use(session({
    name: 'emechanic.sid', secret: sessionSecret, resave: false, saveUninitialized: false,
    store: MongoStore.create({ client: mongoose.connection.getClient(), dbName: mongoose.connection.name }),
    cookie: { httpOnly: true, sameSite: 'strict', secure: cookieSecure, maxAge: 8 * 60 * 60 * 1000 }
  }));
  app.use(currentUser);
  app.use('/api', (req, res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) &&
        (req.get('content-type') || '').split(';')[0].trim().toLowerCase() !== 'application/json') {
      return res.status(415).json({ message: 'Zahtjev mora biti u JSON formatu.' });
    }
    next();
  });
  app.use('/api/auth', authRoutes);
  app.use('/api', requireUser);
  app.get('/api/search', searchController.list);
  app.use('/api/users', userRoutes);
  app.use('/api/transfers', transferRoutes);
  app.use('/api/clients', clientRoutes);
  app.use('/api/articles', articleRoutes);
  app.use('/api/records', recordRoutes);
  app.use('/api', (req, res) => res.status(404).json({ message: 'Tražena adresa ne postoji.' }));
  const publicDir = path.join(__dirname, '../public');
  app.get('/', (req, res) => res.sendFile(path.join(publicDir, req.user ? 'index.html' : 'login.html')));
  app.get(['/index.html', '/app.js'], (req, res) => {
    if (!req.user) return res.redirect('/');
    res.sendFile(path.join(publicDir, req.path.slice(1)));
  });
  app.get(['/login.html', '/login.js', '/styles.css', '/auth.css'], (req, res) => {
    res.sendFile(path.join(publicDir, req.path.slice(1)));
  });
  app.use(errorHandler);
  return app;
}

module.exports = createApp;
