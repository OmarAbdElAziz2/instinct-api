/**
 * هوية / Huwiyya — back end for the studio site.
 *
 * Mount on the shared Node service:
 *
 *   const huwiyya = require('./routes/huwiyya.router');
 *   app.use('/api/huwiyya', huwiyya);
 *
 * The front end (assets/js/app.js) posts to
 *   POST https://instinct-api.vercel.app/api/huwiyya/contact
 * with JSON:
 *   { name, email, projectType, budget, message, company, locale }
 * `company` is a honeypot: real users leave it empty.
 *
 * Routes
 *   GET  /health    → liveness + model state
 *   POST /contact   → validate, rate-limit, store one enquiry
 *
 * Everything this file needs is express, mongoose and node's crypto.
 * No other dependency is required, so it drops into any Express app that
 * already has a mongoose connection open (mongoose.model reuses the
 * existing connection and does not open a second one).
 */

'use strict';

const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');

/* ------------------------------------------------------------------ *
 * Model
 * ------------------------------------------------------------------ */

const PROJECT_TYPES = ['identity', 'digital', 'packaging', 'motion', 'other'];
const BUDGETS = ['under-10k', '10k-25k', '25k-50k', '50k-plus', 'unsure'];
const LOCALES = ['ar', 'en'];

const enquirySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 180 },
    projectType: { type: String, enum: PROJECT_TYPES, default: 'other', index: true },
    budget: { type: String, enum: BUDGETS, default: 'unsure' },
    message: { type: String, required: true, trim: true, maxlength: 4000 },
    locale: { type: String, enum: LOCALES, default: 'ar' },

    /* where it came from, for abuse triage — never shown in the UI */
    source: { type: String, default: 'site' },
    ipHash: { type: String, index: true },
    userAgent: { type: String, maxlength: 300 },

    /* the studio works through enquiries; this is the only mutable field */
    status: {
      type: String,
      enum: ['new', 'read', 'replied', 'archived', 'spam'],
      default: 'new',
      index: true
    }
  },
  { timestamps: true, collection: 'huwiyya_enquiries' }
);

/* newest first is how every inbox view reads it */
enquirySchema.index({ createdAt: -1 });

const Enquiry =
  mongoose.models.HuwiyyaEnquiry || mongoose.model('HuwiyyaEnquiry', enquirySchema);

/* ------------------------------------------------------------------ *
 * Helpers
 * ------------------------------------------------------------------ */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/* Strip control characters and collapse runs of whitespace. Arabic text
 * arrives with ZWJ/ZWNJ and RTL marks that are legitimate, so those stay. */
function clean(value, max) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
    .slice(0, max);
}

/* A stable, non-reversible key for rate limiting. Salt it so a leaked log
 * cannot be turned back into an address list. */
function hashIp(req) {
  const ip =
    (req.headers['x-forwarded-for'] || '').toString().split(',')[0].trim() ||
    req.ip ||
    req.connection?.remoteAddress ||
    'unknown';
  return crypto
    .createHash('sha256')
    .update(ip + '|' + (process.env.HUWIYYA_IP_SALT || 'huwiyya-site'))
    .digest('hex')
    .slice(0, 32);
}

/* In-memory sliding window. Fine for one shared instance; if the service
 * ever runs more than one replica, move this to Mongo or Redis. */
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 5;
const hits = new Map();

function rateLimited(key) {
  const now = Date.now();
  const list = (hits.get(key) || []).filter((t) => now - t < WINDOW_MS);
  list.push(now);
  hits.set(key, list);

  /* keep the map from growing without bound */
  if (hits.size > 5000) {
    for (const [k, v] of hits) {
      if (!v.length || now - v[v.length - 1] > WINDOW_MS) hits.delete(k);
    }
  }
  return list.length > MAX_PER_WINDOW;
}

/* ------------------------------------------------------------------ *
 * Router
 * ------------------------------------------------------------------ */

const router = express.Router();

router.get('/health', (req, res) => {
  res.json({
    ok: true,
    app: 'huwiyya',
    mongo: mongoose.connection.readyState === 1 ? 'ready' : 'down',
    time: new Date().toISOString()
  });
});

router.post('/contact', async (req, res, next) => {
  try {
    const body = req.body || {};

    /* Honeypot. Answer 200 so a bot cannot tell it was caught. */
    if (typeof body.company === 'string' && body.company.trim() !== '') {
      return res.status(200).json({ ok: true, id: null });
    }

    const name = clean(body.name, 120);
    const email = clean(body.email, 180).toLowerCase();
    const message = clean(body.message, 4000);
    const projectType = PROJECT_TYPES.includes(body.projectType) ? body.projectType : 'other';
    const budget = BUDGETS.includes(body.budget) ? body.budget : 'unsure';
    const locale = LOCALES.includes(body.locale) ? body.locale : 'ar';

    const errors = [];
    if (name.length < 2) errors.push('name');
    if (!EMAIL_RE.test(email)) errors.push('email');
    if (message.length < 10) errors.push('message');

    if (errors.length) {
      return res.status(422).json({
        ok: false,
        error: 'validation_failed',
        fields: errors
      });
    }

    const ipHash = hashIp(req);
    if (rateLimited(ipHash)) {
      return res.status(429).json({
        ok: false,
        error: 'too_many_requests',
        message: 'Too many messages from this address. Try again later.'
      });
    }

    const doc = await Enquiry.create({
      name,
      email,
      projectType,
      budget,
      message,
      locale,
      source: clean(body.source, 40) || 'site',
      ipHash,
      userAgent: clean(req.headers['user-agent'] || '', 300)
    });

    return res.status(201).json({ ok: true, id: doc._id.toString() });
  } catch (err) {
    return next(err);
  }
});

/* Anything else under /api/huwiyya is a 404 in JSON, not HTML. */
router.use((req, res) => {
  res.status(404).json({ ok: false, error: 'not_found' });
});

/* Errors stay JSON. Validation and duplicate-key errors are the client's
 * problem; everything else is logged by the host app. */
router.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err && err.name === 'ValidationError') {
    return res.status(422).json({ ok: false, error: 'validation_failed' });
  }
  console.error('[huwiyya] contact error:', err && err.message);
  return res.status(500).json({ ok: false, error: 'server_error' });
});

module.exports = router;
module.exports.Enquiry = Enquiry;
module.exports.constants = { PROJECT_TYPES, BUDGETS, LOCALES };
