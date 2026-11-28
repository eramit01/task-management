const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const session = require('express-session');
const MongoStore = require('connect-mongo');
const apiRoutes = require('./routes');
const { apiRateLimiter } = require('./middleware/rateLimiter');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

function createApp() {
  const app = express();
  const isProd = process.env.NODE_ENV === 'production';

  // Trust proxy for accurate req.ip behind reverse proxy (Nginx / Render / Railway / Cloudflare)
  const trustProxy = process.env.TRUST_PROXY ? Number(process.env.TRUST_PROXY) : 1;
  app.set('trust proxy', trustProxy);

  app.use(
    helmet({
      contentSecurityPolicy: false, // Allow Google Fonts & inline PWA scripts cleanly
    })
  );

  const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5000')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true }));

  const mongoUrl = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/employee_management';
  const NINETY_DAYS_SEC = 90 * 24 * 60 * 60;
  app.use(
    session({
      name: 'etms.sid',
      secret: process.env.SESSION_SECRET || 'dev-fallback-secret-change-in-prod',
      resave: false,
      saveUninitialized: false,
      rolling: true, // Refresh persistent session cookie on every visit
      store: MongoStore.create({
        mongoUrl,
        collectionName: 'sessions',
        ttl: NINETY_DAYS_SEC,
      }),
      cookie: {
        httpOnly: true,
        secure: isProd,
        sameSite: isProd && process.env.CROSS_SITE_COOKIES === 'true' ? 'none' : 'lax',
        maxAge: NINETY_DAYS_SEC * 1000, // Stay logged in for 90 days (rolling)
      },
    })
  );

  // API routes
  app.use('/api/v1', apiRateLimiter, apiRoutes);
  app.use('/api/v1', notFoundHandler);

  // Serve unified Frontend + PWA
  const frontendDir = path.resolve(__dirname, '../../Frontend');
  app.use(express.static(frontendDir, { extensions: ['html'] }));

  app.get('/', (req, res) => {
    res.sendFile(path.join(frontendDir, 'index.html'));
  });

  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
