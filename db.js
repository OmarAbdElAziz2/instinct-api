'use strict';

const mongoose = require('mongoose');

const APPS = ['wird', 'devvault', 'dukkan', 'masr'];
const STATE_NAMES = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

const connections = Object.create(null);

function mongoUri() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set');
  return uri;
}

function clusterHost() {
  try {
    const uri = mongoUri();
    const withoutScheme = uri.replace(/^mongodb(\+srv)?:\/\//, '');
    const afterAt = withoutScheme.includes('@') ? withoutScheme.split('@').pop() : withoutScheme;
    return afterAt.split(/[/?]/)[0];
  } catch (err) {
    return null;
  }
}

function connect(app) {
  if (connections[app]) return connections[app];
  const conn = mongoose.createConnection(mongoUri(), {
    dbName: app,
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
    maxPoolSize: 5,
    minPoolSize: 0,
  });
  conn.on('connected', () => console.log(`[mongo:${app}] connected to database "${conn.name}"`));
  conn.on('error', (err) => console.error(`[mongo:${app}] ${err.message}`));
  conn.on('disconnected', () => console.warn(`[mongo:${app}] disconnected`));
  connections[app] = conn;
  return conn;
}

async function connectAll() {
  const settled = await Promise.allSettled(APPS.map((app) => connect(app).asPromise()));
  settled.forEach((result, index) => {
    if (result.status === 'rejected') {
      const reason = result.reason && result.reason.message ? result.reason.message : String(result.reason);
      console.error(`[mongo:${APPS[index]}] initial connect failed: ${reason}`);
    }
  });
  return connections;
}

function connection(app) {
  // Lazily create so routers can be built at require time; mongoose buffers
  // queries until the connection is established.
  const conn = connections[app] || connect(app);
  return conn;
}

async function ping(app) {
  const conn = connections[app];
  if (!conn || conn.readyState !== 1) return null;
  const started = Date.now();
  try {
    await conn.db.admin().command({ ping: 1 });
    return Date.now() - started;
  } catch (err) {
    return null;
  }
}

async function ensureConnected(app, budgetMs = 9000) {
  const conn = connect(app);
  if (conn.readyState === 1) return conn;
  const attempt = conn.asPromise().catch(() => null);
  await Promise.race([attempt, new Promise((resolve) => setTimeout(resolve, budgetMs))]);
  return conn;
}

async function status() {
  const apps = {};
  let ready = true;
  // Serverless cold starts have no background connection warmup, so probe by
  // actively establishing every connection before reporting.
  await Promise.allSettled(APPS.map((app) => ensureConnected(app)));
  await Promise.all(
    APPS.map(async (app) => {
      const conn = connections[app];
      const state = conn ? STATE_NAMES[conn.readyState] || 'unknown' : 'not_initialised';
      const connected = state === 'connected';
      if (!connected) ready = false;
      const pingMs = connected ? await ping(app) : null;
      if (connected && pingMs === null) ready = false;
      apps[app] = {
        state,
        database: conn ? conn.name : app,
        pingMs,
      };
    })
  );
  return { ready, cluster: clusterHost(), apps };
}

async function closeAll() {
  await Promise.all(APPS.map((app) => (connections[app] ? connections[app].close() : Promise.resolve())));
}

module.exports = { APPS, connect, connectAll, connection, closeAll, status, clusterHost };
