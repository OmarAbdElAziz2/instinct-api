'use strict';

/**
 * Seed one site database.
 *
 *   MONGODB_URI=... node scripts/seed-site.js bodrin
 *
 * Each site owns its own database (dbName === slug), which is the same
 * isolation the service mounts them with. Site modules that were written
 * against the global mongoose instance are loaded through the same shim the
 * server uses, so their models land on this connection and not another site's.
 */

const path = require('path');
const Module = require('module');
const mongoose = require('mongoose');

const slug = process.argv[2];
if (!slug) {
  console.error('usage: node scripts/seed-site.js <slug>');
  process.exit(2);
}
const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error('MONGODB_URI is not set');
  process.exit(2);
}

const root = path.join(__dirname, '..');
const siteDir = path.join(root, 'sites', slug);

const conn = mongoose.createConnection(uri, { dbName: slug, serverSelectionTimeoutMS: 15000 });

function facade() {
  const f = Object.create(mongoose);
  f.model = (...args) => conn.model(...args);
  f.connect = () => conn.asPromise();
  f.disconnect = () => conn.close();
  f.createConnection = () => conn;
  Object.defineProperty(f, 'connection', { get: () => conn, configurable: true, enumerable: true });
  Object.defineProperty(f, 'models', { get: () => conn.models, configurable: true });
  return f;
}
const F = facade();

const originalLoad = Module._load;
Module._load = function seedAwareLoad(request, parent, isMain) {
  if (request === 'mongoose' && parent && parent.filename && parent.filename.startsWith(siteDir + path.sep)) {
    return F;
  }
  return originalLoad.apply(this, arguments);
};

async function run() {
  await conn.asPromise();
  let result;
  switch (slug) {
    case 'bodrin': {
      const mod = require(path.join(root, 'bodrin.js'));
      result = await mod.seed(mod.models(conn));
      break;
    }
    case 'masoura': {
      const mod = require(path.join(root, 'masoura.js'));
      result = await mod.seed(mod.models(conn));
      break;
    }
    case 'khuta': {
      const mod = require(path.join(root, 'khuta.js'));
      result = await mod.seed(conn);
      break;
    }
    case 'kouzina': {
      const mod = require(path.join(siteDir, 'seed.js'));
      result = await mod.seed();
      break;
    }
    case 'luadhan': {
      const mod = require(path.join(siteDir, 'seed.js'));
      result = await mod.main();
      break;
    }
    case 'midan': {
      const mod = require(path.join(siteDir, 'midan.js'));
      result = await mod.seed();
      break;
    }
    case 'huwiyya': {
      result = { ok: true, note: 'no content to seed; contact form only' };
      break;
    }
    default:
      throw new Error(`unknown site: ${slug}`);
  }
  console.log(`[seed:${slug}]`, JSON.stringify(result));
  await conn.close();
}

run().catch(async (err) => {
  console.error(`[seed:${slug}] failed:`, err.message);
  try { await conn.close(); } catch (e) { /* ignore */ }
  process.exit(1);
});
