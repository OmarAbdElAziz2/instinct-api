/**
 * Luadhan API — one self-contained Express router.
 *
 * Mount it on the shared Node service:
 *     const luadhan = require('./luadhan-router');
 *     app.use('/api/luadhan', luadhan);
 *
 * It defines its own Mongoose models (prefixed `Luadhan*` so they cannot
 * collide with another site on the same database) and connects lazily from
 * MONGODB_URI, so it works whether or not the host connects first.
 *
 * No listen(), no timers, no top-level side effects: requiring this file only
 * builds a Router.
 */
'use strict';

const express = require('express');
const mongoose = require('mongoose');

/* ------------------------------------------------------------------ connect */
let connection = null;

function connect() {
  if (mongoose.connection.readyState === 1) return Promise.resolve(mongoose);
  if (connection) return connection;
  const uri = process.env.MONGODB_URI || process.env.MONGO_URL;
  if (!uri) return Promise.reject(new Error('MONGODB_URI is not set'));
  connection = mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 })
    .then(() => mongoose)
    .catch((err) => { connection = null; throw err; });
  return connection;
}

/* -------------------------------------------------------------------- models */
const bilingual = { ar: { type: String, default: '' }, en: { type: String, default: '' } };

const messageSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, default: '', trim: true, lowercase: true, maxlength: 160 },
  phone: { type: String, required: true, trim: true, maxlength: 32 },
  subject: { type: String, default: 'general', enum: ['general', 'programmes', 'classes', 'charity', 'visit'] },
  body: { type: String, required: true, trim: true, maxlength: 4000 },
  locale: { type: String, default: 'ar', enum: ['ar', 'en'] },
  handled: { type: Boolean, default: false },
  handledAt: { type: Date, default: null }
}, { timestamps: true });

const registrationSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, default: '', trim: true, lowercase: true, maxlength: 160 },
  phone: { type: String, required: true, trim: true, maxlength: 32 },
  kind: { type: String, default: 'programme', enum: ['programme', 'class'] },
  slug: { type: String, required: true, trim: true, maxlength: 80 },
  seats: { type: Number, default: 1, min: 1, max: 10 },
  notes: { type: String, default: '', maxlength: 500 },
  status: { type: String, default: 'received', enum: ['received', 'confirmed', 'waitlist', 'cancelled'] },
  locale: { type: String, default: 'ar', enum: ['ar', 'en'] }
}, { timestamps: true });

const donationSchema = new mongoose.Schema({
  name: { type: String, default: '', trim: true, maxlength: 120 },
  email: { type: String, default: '', trim: true, lowercase: true, maxlength: 160 },
  phone: { type: String, default: '', trim: true, maxlength: 32 },
  amount: { type: Number, required: true, min: 10, max: 1000000 },
  currency: { type: String, default: 'EGP', enum: ['EGP'] },
  projectSlug: { type: String, default: '', trim: true, maxlength: 80 },
  frequency: { type: String, default: 'once', enum: ['once', 'monthly'] },
  anonymous: { type: Boolean, default: false },
  note: { type: String, default: '', maxlength: 500 },
  status: { type: String, default: 'pledged', enum: ['pledged', 'received', 'cancelled'] },
  locale: { type: String, default: 'ar', enum: ['ar', 'en'] }
}, { timestamps: true });

const subscriberSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, trim: true, lowercase: true, maxlength: 160 },
  locale: { type: String, default: 'ar', enum: ['ar', 'en'] },
  active: { type: Boolean, default: true }
}, { timestamps: true });

const programmeSchema = new mongoose.Schema({
  slug: { type: String, required: true, unique: true, trim: true },
  category: { type: String, default: 'quran', enum: ['quran', 'lecture', 'class', 'family', 'youth', 'trip'] },
  title: bilingual,
  desc: bilingual,
  startAt: { type: Date, required: true },
  endAt: Date,
  place: bilingual,
  price: { type: Number, default: 0, min: 0 },
  seats: { type: Number, default: 0, min: 0 },
  taken: { type: Number, default: 0, min: 0 },
  featured: { type: Boolean, default: false },
  published: { type: Boolean, default: true }
}, { timestamps: true });

const scholarSchema = new mongoose.Schema({
  slug: { type: String, required: true, unique: true, trim: true },
  name: bilingual,
  initials: { type: String, default: '' },
  role: bilingual,
  bio: bilingual,
  subjects: bilingual,
  order: { type: Number, default: 0 }
}, { timestamps: true });

const classSchema = new mongoose.Schema({
  day: bilingual,
  time: { type: String, default: '' },
  title: bilingual,
  teacher: { type: String, default: '' },
  room: bilingual,
  level: bilingual,
  order: { type: Number, default: 0 }
}, { timestamps: true });

const projectSchema = new mongoose.Schema({
  slug: { type: String, required: true, unique: true, trim: true },
  title: bilingual,
  desc: bilingual,
  goal: { type: Number, required: true, min: 0 },
  raised: { type: Number, default: 0, min: 0 },
  currency: { type: String, default: 'EGP' },
  active: { type: Boolean, default: true }
}, { timestamps: true });

function jsonPlugin(schema) {
  schema.set('toJSON', {
    virtuals: true,
    versionKey: false,
    transform: (_doc, ret) => {
      ret.id = ret._id;
      delete ret._id;
      return ret;
    }
  });
}
[messageSchema, registrationSchema, donationSchema, subscriberSchema, programmeSchema, scholarSchema, classSchema, projectSchema].forEach(jsonPlugin);

const Message = mongoose.models.LuadhanMessage || mongoose.model('LuadhanMessage', messageSchema);
const Registration = mongoose.models.LuadhanRegistration || mongoose.model('LuadhanRegistration', registrationSchema);
const Donation = mongoose.models.LuadhanDonation || mongoose.model('LuadhanDonation', donationSchema);
const Subscriber = mongoose.models.LuadhanSubscriber || mongoose.model('LuadhanSubscriber', subscriberSchema);
const Programme = mongoose.models.LuadhanProgramme || mongoose.model('LuadhanProgramme', programmeSchema);
const Scholar = mongoose.models.LuadhanScholar || mongoose.model('LuadhanScholar', scholarSchema);
const ClassSession = mongoose.models.LuadhanClass || mongoose.model('LuadhanClass', classSchema);
const Project = mongoose.models.LuadhanProject || mongoose.model('LuadhanProject', projectSchema);

/* --------------------------------------------------------------------- site */
const SITE = {
  nameAr: 'اللؤذن',
  nameEn: 'Al Luadhan',
  taglineAr: 'مركز إسلامي مجتمعي',
  taglineEn: 'Community Islamic Center',
  city: 'cairo',
  phone: '+20 100 000 0000',
  email: 'info@luadhan.org',
  addressAr: 'شارع الجمهورية، شبين القناطر، القليوبية',
  addressEn: 'El-Gomhoreya St, Shibin El-Qanater, Qalyubia',
  hoursAr: 'يوميًا من الفجر إلى العشاء',
  hoursEn: 'Daily, from Fajr to Isha',
  currencyAr: 'ج.م',
  currencyEn: 'EGP',
  founded: 1998
};

const STATS = [
  { value: 28, suffixAr: 'عامًا', suffixEn: 'yrs', labelAr: 'عامًا من الخدمة', labelEn: 'years of service' },
  { value: 1240, suffixAr: 'طالب', suffixEn: 'students', labelAr: 'طالبًا في الحلقات', labelEn: 'students in circles' },
  { value: 42, suffixAr: 'حلقة', suffixEn: 'circles', labelAr: 'حلقة أسبوعية', labelEn: 'weekly circles' },
  { value: 16, suffixAr: 'عالمًا', suffixEn: 'scholars', labelAr: 'عالمًا ومدرّسًا', labelEn: 'scholars and teachers' }
];

const ZAKAT = {
  nisabGold: 5950,
  nisabSilver: 420,
  noteAr: 'قيمة النصاب محسوبة على سعر جرام الذهب عيار 21 وقت آخر تحديث، وهي قابلة للتعديل يدويًا. راجع عالمًا أو جهة الإفتاء قبل إخراج زكاة مالك.',
  noteEn: 'The nisab is based on the price of 21k gold at the last update, and can be edited by hand. Check with a scholar or your local fatwa body before paying.'
};

/* ------------------------------------------------------------------- helpers */
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function adminOnly(req, res, next) {
  const token = process.env.LUADHAN_ADMIN_TOKEN;
  const given = req.get('x-admin-token') || '';
  if (!token) return res.status(503).json({ error: 'admin_token_not_configured' });
  if (given !== token) return res.status(401).json({ error: 'unauthorized' });
  next();
}

/* Small in-memory rate limit: 20 writes per IP per 10 minutes. */
const hits = new Map();
function rateLimit(req, res, next) {
  const key = (req.ip || 'unknown') + ':' + req.path;
  const now = Date.now();
  const entry = hits.get(key) || { count: 0, reset: now + 10 * 60 * 1000 };
  if (now > entry.reset) { entry.count = 0; entry.reset = now + 10 * 60 * 1000; }
  entry.count += 1;
  hits.set(key, entry);
  if (hits.size > 5000) hits.clear();
  if (entry.count > 20) return res.status(429).json({ error: 'too_many_requests' });
  next();
}

function clean(value, max) {
  return String(value == null ? '' : value).trim().slice(0, max || 500);
}

function requireFields(body, fields) {
  const missing = fields.filter((f) => !clean(body[f], 200));
  return missing;
}

/* -------------------------------------------------------------------- router */
const router = express.Router();

router.use(express.json({ limit: '64kb' }));
router.use((req, res, next) => {
  connect().then(() => next()).catch((err) => {
    res.status(503).json({ error: 'database_unavailable', detail: err.message });
  });
});

router.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'luadhan-api', db: mongoose.connection.readyState === 1, time: new Date().toISOString() });
});

/* Everything the front end needs in one call. */
router.get('/site', wrap(async (_req, res) => {
  const [programmes, scholars, classes, projects] = await Promise.all([
    Programme.find({ published: true }).sort({ startAt: 1 }).lean(),
    Scholar.find().sort({ order: 1 }).lean(),
    ClassSession.find().sort({ order: 1 }).lean(),
    Project.find({ active: true }).lean()
  ]);
  res.json({
    site: SITE,
    stats: STATS,
    zakat: ZAKAT,
    programmes: programmes.map((p) => Object.assign(p, { id: String(p._id) })),
    scholars: scholars.map((s) => Object.assign(s, { id: String(s._id) })),
    classes: classes.map((c) => Object.assign(c, { id: String(c._id) })),
    projects: projects.map((p) => Object.assign(p, { id: String(p._id) }))
  });
}));

router.get('/programmes', wrap(async (req, res) => {
  const query = { published: true };
  if (req.query.category) query.category = String(req.query.category);
  if (req.query.upcoming === '1') query.startAt = { $gte: new Date() };
  const list = await Programme.find(query).sort({ startAt: 1 }).lean();
  res.json(list);
}));

router.get('/programmes/:slug', wrap(async (req, res) => {
  const one = await Programme.findOne({ slug: req.params.slug, published: true }).lean();
  if (!one) return res.status(404).json({ error: 'not_found' });
  res.json(one);
}));

router.get('/scholars', wrap(async (_req, res) => res.json(await Scholar.find().sort({ order: 1 }).lean())));
router.get('/classes', wrap(async (_req, res) => res.json(await ClassSession.find().sort({ order: 1 }).lean())));
router.get('/projects', wrap(async (_req, res) => res.json(await Project.find({ active: true }).lean())));

/* --- registrations ------------------------------------------------------- */
router.post('/registrations', rateLimit, wrap(async (req, res) => {
  const missing = requireFields(req.body, ['name', 'phone', 'slug']);
  if (missing.length) return res.status(422).json({ error: 'missing_fields', fields: missing });

  const programme = await Programme.findOne({ slug: clean(req.body.slug, 80) });
  if (!programme) return res.status(404).json({ error: 'unknown_programme' });

  const seats = Math.min(10, Math.max(1, Number(req.body.seats) || 1));
  const remaining = Math.max(0, programme.seats - programme.taken);
  const status = programme.seats > 0 && seats > remaining ? 'waitlist' : 'received';

  const doc = await Registration.create({
    name: clean(req.body.name, 120),
    email: clean(req.body.email, 160),
    phone: clean(req.body.phone, 32),
    kind: req.body.kind === 'class' ? 'class' : 'programme',
    slug: programme.slug,
    seats,
    notes: clean(req.body.notes, 500),
    status,
    locale: req.body.locale === 'en' ? 'en' : 'ar'
  });

  if (status === 'received') {
    await Programme.updateOne({ _id: programme._id }, { $inc: { taken: seats } });
  }
  res.status(201).json({ id: doc.id, status, remaining: Math.max(0, remaining - seats) });
}));

router.get('/registrations', adminOnly, wrap(async (req, res) => {
  const list = await Registration.find({}).sort({ createdAt: -1 }).limit(Math.min(200, Number(req.query.limit) || 50));
  res.json(list);
}));

router.patch('/registrations/:id', adminOnly, wrap(async (req, res) => {
  const allowed = ['received', 'confirmed', 'waitlist', 'cancelled'];
  if (!allowed.includes(req.body.status)) return res.status(422).json({ error: 'bad_status' });
  const doc = await Registration.findByIdAndUpdate(req.params.id, { status: req.body.status }, { new: true });
  if (!doc) return res.status(404).json({ error: 'not_found' });
  res.json(doc);
}));

/* --- messages ------------------------------------------------------------ */
router.post('/messages', rateLimit, wrap(async (req, res) => {
  const missing = requireFields(req.body, ['name', 'phone', 'body']);
  if (missing.length) return res.status(422).json({ error: 'missing_fields', fields: missing });
  const doc = await Message.create({
    name: clean(req.body.name, 120),
    email: clean(req.body.email, 160),
    phone: clean(req.body.phone, 32),
    subject: ['general', 'programmes', 'classes', 'charity', 'visit'].includes(req.body.subject) ? req.body.subject : 'general',
    body: clean(req.body.body, 4000),
    locale: req.body.locale === 'en' ? 'en' : 'ar'
  });
  res.status(201).json({ id: doc.id, status: 'received' });
}));

router.get('/messages', adminOnly, wrap(async (req, res) => {
  const list = await Message.find({}).sort({ createdAt: -1 }).limit(Math.min(200, Number(req.query.limit) || 50));
  res.json(list);
}));

router.patch('/messages/:id', adminOnly, wrap(async (req, res) => {
  const doc = await Message.findByIdAndUpdate(req.params.id, { handled: !!req.body.handled, handledAt: req.body.handled ? new Date() : null }, { new: true });
  if (!doc) return res.status(404).json({ error: 'not_found' });
  res.json(doc);
}));

/* --- donations ----------------------------------------------------------- */
router.post('/donations', rateLimit, wrap(async (req, res) => {
  const amount = Number(req.body.amount);
  if (!Number.isFinite(amount) || amount < 10) return res.status(422).json({ error: 'bad_amount' });
  if (amount > 1000000) return res.status(422).json({ error: 'amount_too_large' });

  const doc = await Donation.create({
    name: clean(req.body.name, 120),
    email: clean(req.body.email, 160),
    phone: clean(req.body.phone, 32),
    amount: Math.round(amount),
    projectSlug: clean(req.body.projectSlug, 80),
    frequency: req.body.frequency === 'monthly' ? 'monthly' : 'once',
    anonymous: !!req.body.anonymous,
    note: clean(req.body.note, 500),
    locale: req.body.locale === 'en' ? 'en' : 'ar'
  });
  res.status(201).json({ id: doc.id, status: doc.status, amount: doc.amount });
}));

router.get('/donations', adminOnly, wrap(async (req, res) => {
  const [list, totals] = await Promise.all([
    Donation.find({}).sort({ createdAt: -1 }).limit(Math.min(200, Number(req.query.limit) || 50)),
    Donation.aggregate([{ $match: { status: 'received' } }, { $group: { _id: '$currency', total: { $sum: '$amount' }, count: { $sum: 1 } } }])
  ]);
  res.json({ donations: list, totals });
}));

/* Marking a pledge as received is the only thing that moves a project total. */
router.patch('/donations/:id', adminOnly, wrap(async (req, res) => {
  const allowed = ['pledged', 'received', 'cancelled'];
  if (!allowed.includes(req.body.status)) return res.status(422).json({ error: 'bad_status' });
  const before = await Donation.findById(req.params.id);
  if (!before) return res.status(404).json({ error: 'not_found' });

  const doc = await Donation.findByIdAndUpdate(req.params.id, { status: req.body.status }, { new: true });
  if (before.status !== 'received' && doc.status === 'received' && doc.projectSlug) {
    await Project.updateOne({ slug: doc.projectSlug }, { $inc: { raised: doc.amount } });
  }
  if (before.status === 'received' && doc.status !== 'received' && doc.projectSlug) {
    await Project.updateOne({ slug: doc.projectSlug }, { $inc: { raised: -doc.amount } });
  }
  res.json(doc);
}));

/* --- newsletter ---------------------------------------------------------- */
router.post('/subscribers', rateLimit, wrap(async (req, res) => {
  const email = clean(req.body.email, 160).toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) return res.status(422).json({ error: 'bad_email' });
  await Subscriber.updateOne(
    { email },
    { $set: { active: true, locale: req.body.locale === 'en' ? 'en' : 'ar' } },
    { upsert: true }
  );
  res.status(201).json({ email, status: 'subscribed' });
}));

router.get('/subscribers', adminOnly, wrap(async (_req, res) => res.json(await Subscriber.find({ active: true }).sort({ createdAt: -1 }).limit(500))));

/* --- admin summary ------------------------------------------------------- */
router.get('/admin/summary', adminOnly, wrap(async (_req, res) => {
  const [registrations, messages, donations, subscribers] = await Promise.all([
    Registration.countDocuments({}),
    Message.countDocuments({ handled: false }),
    Donation.aggregate([{ $group: { _id: '$status', total: { $sum: '$amount' }, count: { $sum: 1 } } }]),
    Subscriber.countDocuments({ active: true })
  ]);
  res.json({ registrations, openMessages: messages, donations, subscribers });
}));

/* ------------------------------------------------------------------- errors */
router.use((err, _req, res, _next) => {
  if (err && err.name === 'ValidationError') {
    return res.status(422).json({ error: 'validation_failed', detail: err.message });
  }
  if (err && err.code === 11000) {
    return res.status(409).json({ error: 'duplicate' });
  }
  console.error('[luadhan]', err && err.message);
  res.status(500).json({ error: 'server_error' });
});

module.exports = router;
module.exports.models = { Message, Registration, Donation, Subscriber, Programme, Scholar, ClassSession, Project };
module.exports.connect = connect;
