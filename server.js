'use strict';

require('dotenv').config();

const express = require('express');
const cors = require('cors');
const pkg = require('./package.json');
const { APPS, connectAll, closeAll, status: mongoStatus } = require('./db');
const buildRouter = require('./routes');
const { mountSites, sitesStatus } = require('./sites');

const PORT = Number(process.env.PORT || 10000);

// GitHub Pages origins (https://<user>.github.io), local dev, and native app shells.
const GITHUB_PAGES = /^https:\/\/[a-z0-9-]+\.github\.io$/i;
const LOCAL_DEV = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
const NATIVE_SHELLS = new Set(['capacitor://localhost', 'ionic://localhost']);
const EXTRA_ORIGINS = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean);

function originAllowed(origin) {
  if (!origin) return true; // native apps, curl, server-to-server
  if (EXTRA_ORIGINS.includes(origin)) return true;
  if (GITHUB_PAGES.test(origin)) return true;
  if (LOCAL_DEV.test(origin)) return true;
  return NATIVE_SHELLS.has(origin);
}

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(
  cors({
    origin(origin, callback) {
      callback(null, originAllowed(origin));
    },
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 86400,
  })
);

app.use(express.json({ limit: '2mb' }));

app.get('/', (req, res) => {
  res.json({
    service: 'instinct-api',
    version: pkg.version,
    health: '/health',
    endpoints: APPS.map((name) => ({
      app: name,
      base: `/api/${name}`,
      auth: `/api/${name}/auth`,
    })),
  });
});

app.get('/health', async (req, res) => {
  const mongo = await mongoStatus();
  const sites = await sitesStatus();
  mongo.sites = sites;
  res.status(mongo.ready ? 200 : 503).json({
    status: mongo.ready ? 'ok' : 'degraded',
    service: 'instinct-api',
    version: pkg.version,
    uptimeSeconds: Math.round(process.uptime()),
    time: new Date().toISOString(),
    mongo,
  });
});

for (const name of APPS) {
  app.use(`/api/${name}`, buildRouter(name));
}

mountSites(app);

app.use((req, res) => {
  res.status(404).json({ error: 'not_found', path: req.path });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || (err.name === 'ValidationError' ? 422 : 500);
  if (status >= 500) console.error('[api] unhandled error:', err);
  res.status(status).json({
    error: err.code || err.name || 'internal_error',
    message: err.message || 'Something went wrong',
    details: err.details,
  });
});

async function start() {
  await connectAll();
  const server = app.listen(PORT, () => {
    console.log(`[api] listening on :${PORT}`);
  });
  const shutdown = async (signal) => {
    console.log(`[api] ${signal} received, closing`);
    server.close();
    await closeAll();
    process.exit(0);
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

if (require.main === module) {
  start();
}

module.exports = app;
