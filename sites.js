'use strict';

/**
 * The seven site APIs, mounted beside the four app mounts.
 *
 * Each site gets its own MongoDB database (dbName === slug) and its own
 * connection, so two sites that both define a "User" or a "Product" model
 * cannot collide or share collections.
 *
 * Two families of module:
 *   builder - exports models(conn) / routes(models), or createRouter(conn),
 *             so the connection is passed in explicitly (bodrin, masoura, khuta)
 *   shim    - written against the global mongoose instance (kouzina, luadhan,
 *             midan, huwiyya). Those are loaded through a module shim that hands
 *             the file a per-site mongoose facade, so mongoose.model() registers
 *             on that site's connection instead of the shared one.
 */

const path = require('path');
const Module = require('module');
const express = require('express');
const mongoose = require('mongoose');

const SITE_APPS = [
  { slug: 'bodrin', kind: 'builder', file: './bodrin' },
  { slug: 'masoura', kind: 'builder', file: './masoura' },
  { slug: 'khuta', kind: 'builder', file: './khuta', factory: 'createRouter' },
  { slug: 'kouzina', kind: 'shim', dir: 'sites/kouzina', entry: 'routes.js' },
  { slug: 'luadhan', kind: 'shim', dir: 'sites/luadhan', entry: 'luadhan.js' },
  { slug: 'midan', kind: 'shim', dir: 'sites/midan', entry: 'midan.js' },
  { slug: 'huwiyya', kind: 'shim', dir: 'sites/huwiyya', entry: 'huwiyya.js' },
];

const connections = Object.create(null);
const shimProxies = new Map();
const state = Object.create(null);

/* --------------------------------------------------------------- shim ---- */
/* Installed once, before any shim module is required. Only files that live
   under a site's own directory see a substituted mongoose. */
const originalLoad = Module._load;
Module._load = function siteAwareLoad(request, parent, isMain) {
  if (request === 'mongoose' && parent && parent.filename && shimProxies.size) {
    for (const [dir, proxy] of shimProxies) {
      if (parent.filename === dir || parent.filename.startsWith(dir + path.sep)) return proxy;
    }
  }
  return originalLoad.apply(this, arguments);
};

function siteConnection(slug) {
  if (connections[slug]) return connections[slug];
  const conn = mongoose.createConnection(process.env.MONGODB_URI, {
    dbName: slug,
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
    maxPoolSize: 5,
    minPoolSize: 0,
  });
  conn.on('connected', () => console.log(`[site:${slug}] connected to "${conn.name}"`));
  conn.on('error', (err) => console.error(`[site:${slug}] ${err.message}`));
  connections[slug] = conn;
  return conn;
}

function mongooseFacade(conn) {
  const facade = Object.create(mongoose);
  facade.model = (...args) => conn.model(...args);
  facade.connect = () => conn.asPromise();
  facade.disconnect = () => conn.close();
  facade.createConnection = () => conn;
  Object.defineProperty(facade, 'connection', { get: () => conn, configurable: true, enumerable: true });
  Object.defineProperty(facade, 'models', { get: () => conn.models, configurable: true });
  return facade;
}

/* -------------------------------------------------------------- mount ---- */
function loadRouter(spec) {
  const conn = siteConnection(spec.slug);

  if (spec.kind === 'builder') {
    const mod = require(spec.file);
    if (spec.factory && typeof mod[spec.factory] === 'function') return mod[spec.factory](conn);
    const models = mod.models(conn);
    return mod.routes(models);
  }

  const dir = path.join(__dirname, spec.dir);
  shimProxies.set(dir, mongooseFacade(conn));
  const loaded = require(path.join(dir, spec.entry));
  const router = loaded && typeof loaded.default === 'function' && typeof loaded !== 'function'
    ? loaded.default
    : loaded;
  return router;
}

function mountSites(app) {
  for (const spec of SITE_APPS) {
    try {
      const router = loadRouter(spec);
      if (typeof router !== 'function') throw new Error('module did not export an Express router');
      const conn = connections[spec.slug];
      // Serverless cold starts have no warm connection, and several site routers
      // answer 503 when mongoose reports "not connected". Hold the request until
      // this site's connection is up instead of failing it.
      app.use(`/api/${spec.slug}`, async (req, res, next) => {
        if (conn.readyState !== 1) {
          try {
            await Promise.race([
              conn.asPromise(),
              new Promise((resolve, reject) => setTimeout(() => reject(new Error('connect timeout')), 9000)),
            ]);
          } catch (err) {
            console.error(`[site:${spec.slug}] connect before request failed: ${err.message}`);
          }
        }
        next();
      });
      app.use(`/api/${spec.slug}`, router);
      state[spec.slug] = { mounted: true, database: spec.slug };
      console.log(`[site:${spec.slug}] mounted at /api/${spec.slug}`);
    } catch (err) {
      state[spec.slug] = { mounted: false, error: err.message };
      console.error(`[site:${spec.slug}] mount failed: ${err.message}`);
    }
  }
  return state;
}

async function sitesStatus() {
  const out = {};
  await Promise.all(
    SITE_APPS.map(async (spec) => {
      const entry = state[spec.slug] || { mounted: false, error: 'not mounted' };
      const conn = connections[spec.slug];
      if (!conn) {
        out[spec.slug] = { ...entry, state: 'not_initialised' };
        return;
      }
      if (conn.readyState !== 1) {
        const attempt = conn.asPromise().catch(() => null);
        await Promise.race([attempt, new Promise((resolve) => setTimeout(resolve, 9000))]);
      }
      let pingMs = null;
      if (conn.readyState === 1) {
        const started = Date.now();
        try {
          await conn.db.admin().command({ ping: 1 });
          pingMs = Date.now() - started;
        } catch (err) {
          pingMs = null;
        }
      }
      out[spec.slug] = {
        ...entry,
        state: conn.readyState === 1 ? 'connected' : 'disconnected',
        database: conn.name,
        pingMs,
      };
    })
  );
  return out;
}

module.exports = { SITE_APPS, mountSites, sitesStatus, siteConnection, mongooseFacade };
