'use strict';
/* ============================================================================
 * ميدان — Midan API
 * Express router + Mongoose models for the Midan learning-games site.
 *
 * Mount on the shared Node service:
 *     app.use('/api/midan', require('./midan'));
 * Models are registered on the shared mongoose connection, so the host's
 * mongoose.connect() call is all that is needed.
 *
 * Endpoints
 *   GET    /                       service meta
 *   GET    /health                 liveness + db state
 *   GET    /meta                   subjects, age bands, difficulty levels
 *   GET    /journeys               ?subject=&age=&limit=
 *   GET    /journeys/:slug
 *   GET    /games                  ?subject=&age=&q=&limit=&skip=
 *   GET    /games/:slug
 *   GET    /games/:slug/scores     ?period=week|all&limit=
 *   POST   /games/:slug/sessions   { score, correct, total, durationMs, level, locale }
 *   GET    /stats                  public counters
 *   POST   /enquiries              school / parent enquiry
 *   GET    /enquiries              admin: list (x-admin-token)
 *   PATCH  /enquiries/:id          admin: change status
 * ========================================================================== */

const express = require('express');
const mongoose = require('mongoose');
const { Schema } = mongoose;

const SUBJECTS = ['math', 'science', 'arabic', 'english', 'logic', 'social'];
const LEVELS = ['starter', 'middle', 'advanced'];
const LOCALES = ['ar', 'en'];

/* ---------------------------------------------------------------------------
 * Models
 * ------------------------------------------------------------------------- */
const bilingual = (required) => ({
  ar: { type: String, required, trim: true, maxlength: 240 },
  en: { type: String, required, trim: true, maxlength: 240 }
});

const JourneySchema = new Schema({
  slug: { type: String, required: true, unique: true, trim: true, lowercase: true, index: true },
  subject: { type: String, required: true, enum: SUBJECTS, index: true },
  ages: { min: { type: Number, required: true }, max: { type: Number, required: true } },
  games: { type: Number, default: 0, min: 0 },
  minutes: { type: Number, default: 0, min: 0 },
  accent: { type: String, default: 'blue' },
  title: bilingual(true),
  summary: bilingual(true),
  stages: [bilingual(false)],
  order: { type: Number, default: 0, index: true },
  published: { type: Boolean, default: true, index: true }
}, { timestamps: true });

JourneySchema.index({ subject: 1, 'ages.min': 1, order: 1 });

const GameSchema = new Schema({
  slug: { type: String, required: true, unique: true, trim: true, lowercase: true, index: true },
  subject: { type: String, required: true, enum: SUBJECTS, index: true },
  ages: { min: { type: Number, required: true }, max: { type: Number, required: true } },
  difficulty: { type: String, enum: LEVELS, default: 'starter', index: true },
  icon: { type: String, default: 'sparkle' },
  accent: { type: String, default: 'blue' },
  title: bilingual(true),
  description: bilingual(true),
  plays: { type: Number, default: 0, min: 0 },
  rating: { type: Number, default: 0, min: 0, max: 5 },
  featured: { type: Boolean, default: false, index: true },
  published: { type: Boolean, default: true, index: true }
}, { timestamps: true });

GameSchema.index({ subject: 1, difficulty: 1, plays: -1 });

const EnquirySchema = new Schema({
  kind: { type: String, enum: ['school', 'parent'], default: 'school', index: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, trim: true, lowercase: true, maxlength: 160 },
  phone: { type: String, required: true, trim: true, maxlength: 40 },
  org: { type: String, trim: true, maxlength: 160 },
  city: { type: String, trim: true, maxlength: 80 },
  students: { type: String, trim: true, maxlength: 20 },
  message: { type: String, trim: true, maxlength: 2000 },
  role: { type: String, trim: true, maxlength: 40 },
  locale: { type: String, enum: LOCALES, default: 'ar' },
  status: { type: String, enum: ['new', 'contacted', 'demo-booked', 'closed', 'spam'], default: 'new', index: true },
  source: { type: String, trim: true, maxlength: 80 },
  page: { type: String, trim: true, maxlength: 200 },
  ip: { type: String, maxlength: 64 },
  userAgent: { type: String, maxlength: 300 }
}, { timestamps: true });

EnquirySchema.index({ createdAt: -1 });
EnquirySchema.index({ email: 1, createdAt: -1 });

const SessionSchema = new Schema({
  game: { type: String, required: true, trim: true, index: true },
  mode: { type: String, enum: ['numbers', 'memory'], default: 'numbers' },
  score: { type: Number, required: true, min: 0, max: 100000 },
  correct: { type: Number, default: 0, min: 0 },
  total: { type: Number, default: 0, min: 0 },
  moves: { type: Number, default: 0, min: 0 },
  durationMs: { type: Number, default: 0, min: 0 },
  level: { type: Number, default: 1, min: 1, max: 3 },
  locale: { type: String, enum: LOCALES, default: 'ar' },
  player: { type: String, trim: true, maxlength: 24 }
}, { timestamps: true });

SessionSchema.index({ game: 1, score: -1, createdAt: -1 });

const Journey = mongoose.models.MidanJourney || mongoose.model('MidanJourney', JourneySchema);
const Game = mongoose.models.MidanGame || mongoose.model('MidanGame', GameSchema);
const Enquiry = mongoose.models.MidanEnquiry || mongoose.model('MidanEnquiry', EnquirySchema);
const PlaySession = mongoose.models.MidanSession || mongoose.model('MidanSession', SessionSchema);

/* ---------------------------------------------------------------------------
 * Helpers
 * ------------------------------------------------------------------------- */
const router = express.Router();
router.use(express.json({ limit: '32kb' }));

router.use((req, res, next) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Headers', 'Content-Type, x-admin-token');
  res.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
  res.set('X-Content-Type-Options', 'nosniff');
  if (req.method === 'OPTIONS') return res.status(204).end();
  next();
});

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const dbReady = () => mongoose.connection.readyState === 1;
const needDb = (req, res, next) => dbReady() ? next() : res.status(503).json({ error: 'db_unavailable' });
const asInt = (v, def, min, max) => {
  const n = parseInt(v, 10);
  if (Number.isNaN(n)) return def;
  return Math.min(Math.max(n, min), max);
};
const clean = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

/* tiny in-memory rate limiter: 6 writes per IP per 10 minutes */
const hits = new Map();
function rateLimit(req, res, next) {
  const key = (req.ip || req.headers['x-forwarded-for'] || 'unknown') + ':' + Math.floor(Date.now() / 600000);
  const n = (hits.get(key) || 0) + 1;
  hits.set(key, n);
  if (hits.size > 5000) hits.clear();
  if (n > 6) return res.status(429).json({ error: 'rate_limited', retryAfter: 600 });
  next();
}

function adminOnly(req, res, next) {
  const token = process.env.MIDAN_ADMIN_TOKEN;
  if (!token) return res.status(503).json({ error: 'admin_token_not_configured' });
  if (req.get('x-admin-token') !== token) return res.status(401).json({ error: 'unauthorized' });
  next();
}

const shape = {
  journey: (j) => ({
    slug: j.slug, subject: j.subject, ages: [j.ages.min, j.ages.max], games: j.games,
    minutes: j.minutes, accent: j.accent, ar: { title: j.title.ar, summary: j.summary.ar },
    en: { title: j.title.en, summary: j.summary.en }, stages: j.stages, order: j.order
  }),
  game: (g) => ({
    slug: g.slug, subject: g.subject, ages: [g.ages.min, g.ages.max], difficulty: g.difficulty,
    icon: g.icon, accent: g.accent, plays: g.plays, rating: g.rating, featured: g.featured,
    ar: { title: g.title.ar, desc: g.description.ar },
    en: { title: g.title.en, desc: g.description.en }
  })
};

/* ---------------------------------------------------------------------------
 * Routes — service
 * ------------------------------------------------------------------------- */
router.get('/', (req, res) => res.json({
  app: 'midan', version: '1.0.0', locale: ['ar', 'en'],
  endpoints: {
    meta: '/meta', journeys: '/journeys', games: '/games',
    sessions: '/games/:slug/sessions', scores: '/games/:slug/scores',
    enquiries: '/enquiries', stats: '/stats', health: '/health'
  }
}));

router.get('/health', (req, res) => res.json({
  ok: true, status: 'ok', service: 'midan', db: dbReady() ? 'connected' : 'disconnected',
  time: new Date().toISOString()
}));

router.get('/meta', (req, res) => res.json({
  app: 'midan',
  subjects: [
    { id: 'math', ar: 'الرياضيات', en: 'Mathematics' },
    { id: 'science', ar: 'العلوم', en: 'Science' },
    { id: 'arabic', ar: 'اللغة العربية', en: 'Arabic' },
    { id: 'english', ar: 'الإنجليزية', en: 'English' },
    { id: 'logic', ar: 'المنطق والبرمجة', en: 'Logic & Coding' },
    { id: 'social', ar: 'الدراسات الاجتماعية', en: 'Social Studies' }
  ],
  ageBands: [{ min: 6, max: 8 }, { min: 8, max: 10 }, { min: 10, max: 12 }],
  levels: LEVELS,
  locales: LOCALES
}));

/* ---------------------------------------------------------------------------
 * Journeys
 * ------------------------------------------------------------------------- */
router.get('/journeys', needDb, wrap(async (req, res) => {
  const q = { published: true };
  if (req.query.subject) q.subject = clean(req.query.subject, 20);
  if (req.query.age) {
    const age = asInt(req.query.age, 0, 4, 14);
    q['ages.min'] = { $lte: age };
    q['ages.max'] = { $gte: age };
  }
  const limit = asInt(req.query.limit, 20, 1, 50);
  const docs = await Journey.find(q).sort({ order: 1, createdAt: 1 }).limit(limit).lean();
  res.json({ count: docs.length, journeys: docs.map(shape.journey) });
}));

router.get('/journeys/:slug', needDb, wrap(async (req, res) => {
  const doc = await Journey.findOne({ slug: clean(req.params.slug, 60), published: true }).lean();
  if (!doc) return res.status(404).json({ error: 'not_found' });
  const games = await Game.find({ subject: doc.subject, published: true })
    .where('ages.min').gte(doc.ages.min).where('ages.max').lte(doc.ages.max)
    .sort({ plays: -1 }).limit(12).lean();
  res.json({ journey: shape.journey(doc), games: games.map(shape.game) });
}));

/* ---------------------------------------------------------------------------
 * Games
 * ------------------------------------------------------------------------- */
router.get('/games', needDb, wrap(async (req, res) => {
  const q = { published: true };
  if (req.query.subject && req.query.subject !== 'all') q.subject = clean(req.query.subject, 20);
  if (req.query.age) {
    const age = asInt(req.query.age, 0, 4, 14);
    q['ages.min'] = { $lte: age };
    q['ages.max'] = { $gte: age };
  }
  if (req.query.q) {
    const rx = new RegExp(clean(req.query.q, 40).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    q.$or = [{ 'title.ar': rx }, { 'title.en': rx }, { 'description.ar': rx }, { 'description.en': rx }];
  }
  const limit = asInt(req.query.limit, 24, 1, 60);
  const skip = asInt(req.query.skip, 0, 0, 500);
  const [docs, total] = await Promise.all([
    Game.find(q).sort({ plays: -1, 'title.ar': 1 }).skip(skip).limit(limit).lean(),
    Game.countDocuments(q)
  ]);
  res.json({ count: docs.length, total, games: docs.map(shape.game) });
}));

router.get('/games/:slug', needDb, wrap(async (req, res) => {
  const doc = await Game.findOne({ slug: clean(req.params.slug, 60), published: true }).lean();
  if (!doc) return res.status(404).json({ error: 'not_found' });
  res.json({ game: shape.game(doc) });
}));

/* ---------------------------------------------------------------------------
 * Play sessions + leaderboard
 * ------------------------------------------------------------------------- */
router.post('/games/:slug/sessions', needDb, rateLimit, wrap(async (req, res) => {
  const slug = clean(req.params.slug, 60);
  const body = req.body || {};
  const rawScore = Number(body.score);
  if (!Number.isFinite(rawScore) || rawScore < 0 || rawScore > 100000) {
    return res.status(422).json({ error: 'invalid_score' });
  }
  const score = Math.round(rawScore);
  const total = asInt(body.total, 0, 0, 200);
  const correct = asInt(body.correct, 0, 0, 200);
  if (total && correct > total) return res.status(422).json({ error: 'invalid_correct' });

  const doc = await PlaySession.create({
    game: slug,
    mode: body.mode === 'memory' ? 'memory' : 'numbers',
    score,
    correct,
    total,
    moves: asInt(body.moves, 0, 0, 500),
    durationMs: asInt(body.durationMs, 0, 0, 3600000),
    level: asInt(body.level, 1, 1, 3),
    locale: LOCALES.indexOf(body.locale) > -1 ? body.locale : 'ar',
    player: clean(body.player, 24)
  });
  await Game.updateOne({ slug }, { $inc: { plays: 1 } }).catch(() => {});

  const better = await PlaySession.countDocuments({ game: slug, score: { $gt: score } });
  res.status(201).json({ ok: true, id: String(doc._id), rank: better + 1 });
}));

router.get('/games/:slug/scores', needDb, wrap(async (req, res) => {
  const slug = clean(req.params.slug, 60);
  const limit = asInt(req.query.limit, 8, 1, 20);
  const q = { game: slug };
  if (req.query.period === 'week') {
    q.createdAt = { $gte: new Date(Date.now() - 7 * 864e5) };
  }
  const docs = await PlaySession.find(q).sort({ score: -1, createdAt: 1 }).limit(limit).lean();
  res.json({
    count: docs.length,
    scores: docs.map((d) => ({ score: d.score, name: d.player || null, level: d.level, at: d.createdAt }))
  });
}));

/* ---------------------------------------------------------------------------
 * Stats
 * ------------------------------------------------------------------------- */
router.get('/stats', needDb, wrap(async (req, res) => {
  const [games, journeys, sessions, enquiries] = await Promise.all([
    Game.countDocuments({ published: true }),
    Journey.countDocuments({ published: true }),
    PlaySession.countDocuments({}),
    Enquiry.countDocuments({})
  ]);
  const agg = await PlaySession.aggregate([{ $group: { _id: null, plays: { $sum: 1 }, avg: { $avg: '$score' } } }]);
  res.json({
    games, journeys, sessions, enquiries,
    averageScore: agg.length ? Math.round(agg[0].avg) : 0
  });
}));

/* ---------------------------------------------------------------------------
 * Enquiries
 * ------------------------------------------------------------------------- */
router.post('/enquiries', needDb, rateLimit, wrap(async (req, res) => {
  const body = req.body || {};
  if (body.trap) return res.status(202).json({ ok: true }); // honeypot: accept, store nothing

  const name = clean(body.name, 120);
  const email = clean(body.email, 160).toLowerCase();
  const phone = clean(body.phone, 40);
  const digits = phone.replace(/\D/g, '');
  const consent = body.consent === true || body.consent === 'true' || body.consent === 'on';

  const errors = {};
  if (name.length < 2) errors.name = 'required';
  if (!EMAIL.test(email)) errors.email = 'invalid';
  if (digits.length < 8) errors.phone = 'invalid';
  if (!consent) errors.consent = 'required';
  if (Object.keys(errors).length) return res.status(422).json({ error: 'validation_failed', fields: errors });

  const doc = await Enquiry.create({
    kind: body.kind === 'parent' ? 'parent' : 'school',
    name, email, phone,
    org: clean(body.org, 160),
    city: clean(body.city, 80),
    students: clean(body.students, 20),
    message: clean(body.message, 2000),
    role: clean(body.role, 40),
    locale: LOCALES.indexOf(body.locale) > -1 ? body.locale : 'ar',
    source: clean(body.source, 80) || 'midan-web',
    page: clean(body.page, 200),
    ip: clean(req.ip || req.headers['x-forwarded-for'], 64),
    userAgent: clean(req.get('user-agent'), 300)
  });
  res.status(201).json({ ok: true, id: String(doc._id), receivedAt: doc.createdAt });
}));

router.get('/enquiries', needDb, adminOnly, wrap(async (req, res) => {
  const q = {};
  if (req.query.status) q.status = clean(req.query.status, 20);
  if (req.query.kind) q.kind = clean(req.query.kind, 10);
  const limit = asInt(req.query.limit, 25, 1, 100);
  const docs = await Enquiry.find(q).sort({ createdAt: -1 }).limit(limit).lean();
  res.json({ count: docs.length, enquiries: docs });
}));

router.patch('/enquiries/:id', needDb, adminOnly, wrap(async (req, res) => {
  const status = clean((req.body || {}).status, 20);
  if (['new', 'contacted', 'demo-booked', 'closed', 'spam'].indexOf(status) === -1) {
    return res.status(422).json({ error: 'invalid_status' });
  }
  const doc = await Enquiry.findByIdAndUpdate(req.params.id, { status }, { returnDocument: 'after' }).lean();
  if (!doc) return res.status(404).json({ error: 'not_found' });
  res.json({ ok: true, enquiry: { id: String(doc._id), status: doc.status } });
}));

/* ---------------------------------------------------------------------------
 * Seed
 * ------------------------------------------------------------------------- */
async function seed() {
  let data;
  try {
    data = require('./seed.json');
  } catch (e) {
    return { ok: false, error: 'seed.json not found next to midan.js' };
  }
  const ops = [];
  data.journeys.forEach((j, i) => {
    ops.push(Journey.updateOne({ slug: j.slug }, {
      $set: {
        subject: j.subject, ages: { min: j.ages[0], max: j.ages[1] }, games: j.games,
        minutes: j.minutes, accent: j.accent, title: { ar: j.title, en: j.titleEn },
        summary: { ar: j.summary, en: j.summaryEn }, stages: j.stages, order: i, published: true
      }
    }, { upsert: true }));
  });
  data.games.forEach((g) => {
    ops.push(Game.updateOne({ slug: g.slug }, {
      $set: {
        subject: g.subject, ages: { min: g.ages[0], max: g.ages[1] }, difficulty: g.difficulty,
        icon: g.icon, plays: g.plays, rating: g.rating, featured: !!g.featured,
        title: { ar: g.title, en: g.titleEn },
        description: { ar: g.desc, en: g.descEn }, published: true
      }
    }, { upsert: true }));
  });
  await Promise.all(ops);
  return { ok: true, journeys: data.journeys.length, games: data.games.length };
}

/* ---------------------------------------------------------------------------
 * Errors
 * ------------------------------------------------------------------------- */
router.use((req, res) => res.status(404).json({ error: 'not_found', path: req.path }));
router.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err && err.name === 'ValidationError') return res.status(422).json({ error: 'validation_failed' });
  console.error('[midan]', err && err.message);
  res.status(500).json({ error: 'server_error' });
});

module.exports = router;
module.exports.router = router;
module.exports.models = { Journey, Game, Enquiry, PlaySession };
module.exports.seed = seed;
module.exports.SUBJECTS = SUBJECTS;
