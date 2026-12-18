'use strict';

/**
 * خطة (Khuta) — Express router + Mongoose models for the agency site.
 *
 * Mount it on the shared Node service (instinct-api) in one of two ways.
 *
 * A) Standalone (no edits to routes.js / models.js):
 *      // server.js
 *      const { connection } = require('./db');
 *      app.use('/api/khuta', require('./khuta').createRouter(connection('khuta')));
 *    and add 'khuta' to APPS in db.js:
 *      const APPS = ['wird', 'devvault', 'dukkan', 'masr', 'khuta'];
 *
 * B) Through the existing builder (gets /auth for free):
 *      // models.js  -> BUILDERS.khuta = require('./khuta').models
 *      // routes.js  -> BUILDERS.khuta = (models) => require('./khuta').routes(models, { requireAuth, requireRole })
 *    then 'khuta' in APPS and buildRouter('khuta') mounts /api/khuta/auth too.
 *
 * Front end expects the base https://<service>.onrender.com/api/khuta
 * and calls GET /services, GET /work, POST /contact.
 */

const express = require('express');
const crypto = require('crypto');

/* ------------------------------------------------------------------ */
/* models                                                             */
/* ------------------------------------------------------------------ */

function khutaModels(conn) {
  const { Schema } = conn.base;

  const Service = conn.model(
    'Service',
    new Schema(
      {
        slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
        order: { type: Number, default: 0, index: true },
        icon: { type: String, default: 'i-shapes' },
        titleAr: { type: String, required: true, trim: true, maxlength: 120 },
        titleEn: { type: String, default: '', trim: true, maxlength: 120 },
        descAr: { type: String, default: '', trim: true, maxlength: 600 },
        descEn: { type: String, default: '', trim: true, maxlength: 600 },
        tagsAr: { type: [String], default: [] },
        tagsEn: { type: [String], default: [] },
        active: { type: Boolean, default: true },
      },
      { timestamps: true }
    )
  );

  const Project = conn.model(
    'Project',
    new Schema(
      {
        slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
        order: { type: Number, default: 0, index: true },
        clientAr: { type: String, required: true, trim: true, maxlength: 80 },
        clientEn: { type: String, default: '', trim: true, maxlength: 80 },
        category: {
          type: String,
          enum: ['identity', 'campaign', 'digital', 'content'],
          default: 'identity',
          index: true,
        },
        year: { type: String, default: '', trim: true, maxlength: 9 },
        pattern: {
          type: String,
          enum: ['orb', 'frame', 'stripes', 'grid', 'wave', 'lines'],
          default: 'grid',
        },
        palette: { type: [String], default: [] },
        titleAr: { type: String, required: true, trim: true, maxlength: 160 },
        titleEn: { type: String, default: '', trim: true, maxlength: 160 },
        summaryAr: { type: String, default: '', trim: true, maxlength: 400 },
        summaryEn: { type: String, default: '', trim: true, maxlength: 400 },
        briefAr: { type: String, default: '', trim: true, maxlength: 1200 },
        briefEn: { type: String, default: '', trim: true, maxlength: 1200 },
        approachAr: { type: String, default: '', trim: true, maxlength: 1200 },
        approachEn: { type: String, default: '', trim: true, maxlength: 1200 },
        results: {
          type: [
            new Schema(
              {
                value: { type: String, required: true, trim: true, maxlength: 24 },
                labelAr: { type: String, default: '', trim: true, maxlength: 80 },
                labelEn: { type: String, default: '', trim: true, maxlength: 80 },
              },
              { _id: false }
            ),
          ],
          default: [],
        },
        tagsAr: { type: [String], default: [] },
        tagsEn: { type: [String], default: [] },
        featured: { type: Boolean, default: false },
        published: { type: Boolean, default: true, index: true },
      },
      { timestamps: true }
    )
  );
  Project.schema.index({ published: 1, order: 1, createdAt: -1 });

  const Message = conn.model(
    'Message',
    new Schema(
      {
        ref: { type: String, required: true, unique: true, index: true },
        name: { type: String, required: true, trim: true, maxlength: 80 },
        email: { type: String, required: true, trim: true, lowercase: true, maxlength: 120 },
        phone: { type: String, default: '', trim: true, maxlength: 24 },
        company: { type: String, default: '', trim: true, maxlength: 80 },
        service: { type: String, default: '', trim: true, maxlength: 60 },
        budget: { type: String, default: '', trim: true, maxlength: 40 },
        message: { type: String, required: true, trim: true, maxlength: 2000 },
        locale: { type: String, enum: ['ar', 'en'], default: 'ar' },
        consent: { type: Boolean, default: false },
        status: {
          type: String,
          enum: ['new', 'read', 'replied', 'archived'],
          default: 'new',
          index: true,
        },
        source: { type: String, default: 'khuta-site', trim: true, maxlength: 60 },
        page: { type: String, default: '', trim: true, maxlength: 400 },
        ipHash: { type: String, default: '' },
        userAgent: { type: String, default: '', maxlength: 300 },
        notes: { type: String, default: '', maxlength: 2000 },
        repliedAt: { type: Date, default: null },
      },
      { timestamps: true }
    )
  );
  Message.schema.index({ createdAt: -1 });
  Message.schema.index(
    { name: 'text', email: 'text', company: 'text', message: 'text' },
    { name: 'message_text' }
  );

  const Subscriber = conn.model(
    'Subscriber',
    new Schema(
      {
        email: { type: String, required: true, unique: true, trim: true, lowercase: true, maxlength: 120 },
        locale: { type: String, enum: ['ar', 'en'], default: 'ar' },
        status: { type: String, enum: ['subscribed', 'unsubscribed'], default: 'subscribed', index: true },
        source: { type: String, default: 'khuta-site', trim: true, maxlength: 60 },
      },
      { timestamps: true }
    )
  );

  return { Service, Project, Message, Subscriber };
}

/* ------------------------------------------------------------------ */
/* helpers                                                            */
/* ------------------------------------------------------------------ */

function asyncHandler(fn) {
  return function wrapped(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function fail(res, status, message, fields) {
  return res.status(status).json({ error: status === 422 ? 'validation_failed' : 'error', message, fields });
}

function pagination(req, defaultLimit = 20, maxLimit = 100) {
  const limit = Math.min(Math.max(Number(req.query.limit) || defaultLimit, 1), maxLimit);
  const page = Math.max(Number(req.query.page) || 1, 1);
  return { limit, page, skip: (page - 1) * limit };
}

function makeRef() {
  // KH-4F7K2Q — short, unambiguous enough to quote in an email
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const bytes = crypto.randomBytes(6);
  let out = '';
  for (let i = 0; i < 6; i += 1) out += alphabet[bytes[i] % alphabet.length];
  return `KH-${out}`;
}

function hashIp(value) {
  return crypto.createHash('sha256').update(String(value || '') + '|khuta').digest('hex').slice(0, 24);
}

function clientIp(req) {
  const forwarded = (req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || req.ip || (req.socket && req.socket.remoteAddress) || '';
}

/* simple in-memory throttle: 6 submissions per IP per 10 minutes */
const hits = new Map();
function throttled(ip, limit = 6, windowMs = 10 * 60 * 1000) {
  const now = Date.now();
  const row = hits.get(ip) || { count: 0, reset: now + windowMs };
  if (now > row.reset) {
    row.count = 0;
    row.reset = now + windowMs;
  }
  row.count += 1;
  hits.set(ip, row);
  if (hits.size > 5000) hits.clear();
  return row.count > limit;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = /^[+]?[\d\s()\-.]{7,22}$/;

function clean(value, max) {
  return String(value == null ? '' : value).trim().slice(0, max);
}

/* ------------------------------------------------------------------ */
/* routes                                                             */
/* ------------------------------------------------------------------ */

function khutaRoutes(models, options) {
  const { Service, Project, Message, Subscriber } = models;
  const opts = options || {};
  const router = express.Router();

  /* Admin guard: the shared service's JWT auth when provided, otherwise a
     static token from the environment. Read-only public routes never need it. */
  let admin = [];
  if (typeof opts.requireAuth === 'function' && typeof opts.requireRole === 'function') {
    const role = opts.requireRole('owner', 'admin');
    admin = [opts.requireAuth('khuta', models)].concat(Array.isArray(role) ? role : [role]);
  } else {
    admin = [
      function adminToken(req, res, next) {
        const expected = process.env.KHUTA_ADMIN_TOKEN;
        const given = req.get('x-admin-token') || '';
        if (expected && given && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected))) {
          return next();
        }
        return res.status(401).json({ error: 'unauthorized', message: 'Admin token required' });
      },
    ];
  }

  const publicProject = (p) => ({
    slug: p.slug,
    clientAr: p.clientAr,
    clientEn: p.clientEn,
    category: p.category,
    year: p.year,
    pattern: p.pattern,
    palette: p.palette,
    titleAr: p.titleAr,
    titleEn: p.titleEn,
    summaryAr: p.summaryAr,
    summaryEn: p.summaryEn,
    briefAr: p.briefAr,
    briefEn: p.briefEn,
    approachAr: p.approachAr,
    approachEn: p.approachEn,
    results: p.results,
    tagsAr: p.tagsAr,
    tagsEn: p.tagsEn,
    featured: p.featured,
  });

  /* ---- public ---- */

  router.get('/', (req, res) => {
    res.json({ app: 'khuta', endpoints: ['/services', '/work', '/work/:slug', '/contact', '/subscribe', '/stats'] });
  });

  router.get(
    '/services',
    asyncHandler(async (req, res) => {
      const services = await Service.find({ active: true }).sort({ order: 1, createdAt: 1 }).lean();
      res.json({ services });
    })
  );

  router.get(
    '/work',
    asyncHandler(async (req, res) => {
      const filter = { published: true };
      if (req.query.category && req.query.category !== 'all') filter.category = req.query.category;
      const { limit } = pagination(req, 30, 60);
      const work = await Project.find(filter).sort({ order: 1, createdAt: 1 }).limit(limit).lean();
      res.json({ work: work.map(publicProject) });
    })
  );

  router.get(
    '/work/:slug',
    asyncHandler(async (req, res) => {
      const project = await Project.findOne({ slug: String(req.params.slug).toLowerCase(), published: true }).lean();
      if (!project) return res.status(404).json({ error: 'not_found', message: 'Project not found' });
      res.json({ project: publicProject(project) });
    })
  );

  router.get(
    '/stats',
    asyncHandler(async (req, res) => {
      const [projects, messages] = await Promise.all([
        Project.countDocuments({ published: true }),
        Message.countDocuments({}),
      ]);
      res.json({ stats: { projects, enquiries: messages } });
    })
  );

  router.post(
    '/contact',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const ip = clientIp(req);

      /* honeypot: a bot fills the hidden field. Answer 201, store nothing. */
      if (body.website) {
        return res.status(201).json({ message: { ref: makeRef(), status: 'new' } });
      }

      if (throttled(ip)) {
        return res.status(429).json({ error: 'rate_limited', message: 'Too many requests, try again later.' });
      }

      const fields = {};
      const name = clean(body.name, 80);
      const email = clean(body.email, 120).toLowerCase();
      const phone = clean(body.phone, 24);
      const message = clean(body.message, 2000);

      if (name.length < 2) fields.name = 'Name is required';
      if (!EMAIL.test(email)) fields.email = 'A valid email is required';
      if (phone && !PHONE.test(phone)) fields.phone = 'Phone number looks invalid';
      if (message.length < 10) fields.message = 'Tell us a little more about the project';
      if (body.consent !== true) fields.consent = 'Consent is required';
      if (Object.keys(fields).length) return fail(res, 422, 'Please check the form', fields);

      const doc = await Message.create({
        ref: makeRef(),
        name,
        email,
        phone,
        company: clean(body.company, 80),
        service: clean(body.service, 60),
        budget: clean(body.budget, 40),
        message,
        locale: body.locale === 'en' ? 'en' : 'ar',
        consent: true,
        status: 'new',
        source: clean(body.source, 60) || 'khuta-site',
        page: clean(body.page, 400),
        ipHash: hashIp(ip),
        userAgent: clean(req.get('user-agent'), 300),
      });

      res.status(201).json({
        message: { ref: doc.ref, status: doc.status, createdAt: doc.createdAt },
      });
    })
  );

  router.get(
    '/contact/:ref',
    asyncHandler(async (req, res) => {
      const doc = await Message.findOne({ ref: String(req.params.ref).toUpperCase() }).lean();
      if (!doc) return res.status(404).json({ error: 'not_found', message: 'No request with that reference' });
      res.json({ request: { ref: doc.ref, status: doc.status, createdAt: doc.createdAt } });
    })
  );

  router.post(
    '/subscribe',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const email = clean(body.email, 120).toLowerCase();
      if (!EMAIL.test(email)) return fail(res, 422, 'A valid email is required', { email: 'Invalid email' });
      if (throttled('sub:' + clientIp(req), 8)) {
        return res.status(429).json({ error: 'rate_limited', message: 'Too many requests, try again later.' });
      }
      await Subscriber.findOneAndUpdate(
        { email },
        { $set: { status: 'subscribed', locale: body.locale === 'en' ? 'en' : 'ar', source: clean(body.source, 60) || 'khuta-site' } },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      res.status(201).json({ ok: true });
    })
  );

  /* ---- admin ---- */

  router.get(
    '/messages',
    ...admin,
    asyncHandler(async (req, res) => {
      const { limit, page, skip } = pagination(req, 20, 100);
      const filter = {};
      if (req.query.status) filter.status = req.query.status;
      if (req.query.q) filter.$text = { $search: String(req.query.q) };
      const [messages, total] = await Promise.all([
        Message.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
        Message.countDocuments(filter),
      ]);
      res.json({ messages, total, page, limit });
    })
  );

  router.patch(
    '/messages/:id',
    ...admin,
    asyncHandler(async (req, res) => {
      const patch = {};
      for (const key of ['status', 'notes']) {
        if (req.body && req.body[key] !== undefined) patch[key] = req.body[key];
      }
      if (patch.status === 'replied') patch.repliedAt = new Date();
      const message = await Message.findByIdAndUpdate(req.params.id, { $set: patch }, { new: true, runValidators: true });
      if (!message) return res.status(404).json({ error: 'not_found', message: 'Message not found' });
      res.json({ message });
    })
  );

  router.delete(
    '/messages/:id',
    ...admin,
    asyncHandler(async (req, res) => {
      const result = await Message.deleteOne({ _id: req.params.id });
      if (!result.deletedCount) return res.status(404).json({ error: 'not_found', message: 'Message not found' });
      res.json({ ok: true });
    })
  );

  router.get(
    '/subscribers',
    ...admin,
    asyncHandler(async (req, res) => {
      const { limit, page, skip } = pagination(req, 50, 200);
      const [subscribers, total] = await Promise.all([
        Subscriber.find({ status: 'subscribed' }).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
        Subscriber.countDocuments({ status: 'subscribed' }),
      ]);
      res.json({ subscribers, total, page, limit });
    })
  );

  router.post(
    '/services',
    ...admin,
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      if (!body.slug || !body.titleAr) return fail(res, 422, 'slug and titleAr are required');
      const service = await Service.create(body);
      res.status(201).json({ service });
    })
  );

  router.patch(
    '/services/:id',
    ...admin,
    asyncHandler(async (req, res) => {
      const service = await Service.findByIdAndUpdate(req.params.id, { $set: req.body || {} }, { new: true, runValidators: true });
      if (!service) return res.status(404).json({ error: 'not_found', message: 'Service not found' });
      res.json({ service });
    })
  );

  router.post(
    '/work',
    ...admin,
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      if (!body.slug || !body.clientAr || !body.titleAr) {
        return fail(res, 422, 'slug, clientAr and titleAr are required');
      }
      const project = await Project.create(body);
      res.status(201).json({ project: publicProject(project) });
    })
  );

  router.patch(
    '/work/:id',
    ...admin,
    asyncHandler(async (req, res) => {
      const project = await Project.findByIdAndUpdate(req.params.id, { $set: req.body || {} }, { new: true, runValidators: true });
      if (!project) return res.status(404).json({ error: 'not_found', message: 'Project not found' });
      res.json({ project: publicProject(project) });
    })
  );

  router.delete(
    '/work/:id',
    ...admin,
    asyncHandler(async (req, res) => {
      const result = await Project.deleteOne({ _id: req.params.id });
      if (!result.deletedCount) return res.status(404).json({ error: 'not_found', message: 'Project not found' });
      res.json({ ok: true });
    })
  );

  router.use((req, res) => res.status(404).json({ error: 'not_found', path: '/api/khuta' + req.path }));

  return router;
}

/* Standalone router factory for the shared service. */
function createRouter(conn, options) {
  const models = khutaModels(conn);
  return khutaRoutes(models, options);
}

/* ------------------------------------------------------------------ */
/* seed                                                               */
/* ------------------------------------------------------------------ */

const SEED_SERVICES = [
  { slug: 'strategy', order: 1, icon: 'i-compass', titleAr: 'استراتيجية العلامة', titleEn: 'Brand strategy', descAr: 'نحدد موقعك، ومن تنافس، ولماذا يختارك العميل — قبل أي تصميم.', descEn: 'We define where you stand, who you compete with, and why clients pick you — before any design.', tagsAr: ['تحديد الموقع', 'الجمهور', 'الرسائل'], tagsEn: ['Positioning', 'Audience', 'Messaging'] },
  { slug: 'identity', order: 2, icon: 'i-shapes', titleAr: 'الهوية البصرية', titleEn: 'Visual identity', descAr: 'شعار ونظام بصري كامل: طباعة، ألوان، شبكة، ودليل استخدام يمنع الفوضى.', descEn: 'A logo and a full visual system: type, colour, grid, and a guide that keeps it consistent.', tagsAr: ['شعار', 'نظام بصري', 'دليل'], tagsEn: ['Logo', 'System', 'Guidelines'] },
  { slug: 'content', order: 3, icon: 'i-pen', titleAr: 'المحتوى والإنتاج', titleEn: 'Content & production', descAr: 'كتابة، تصوير، وأفلام قصيرة تحمل صوت العلامة وتُنتج بمعيار واحد.', descEn: 'Copy, photography and short films that carry the brand voice at one consistent standard.', tagsAr: ['كتابة', 'تصوير', 'فيديو'], tagsEn: ['Copy', 'Photo', 'Video'] },
  { slug: 'performance', order: 4, icon: 'i-chart', titleAr: 'الأداء والإعلانات', titleEn: 'Performance & media', descAr: 'إعلانات مدفوعة تُدار يوميًا، بميزانية واضحة وعائد مقيس بالأرقام.', descEn: 'Paid campaigns managed daily, with a clear budget and a return you can read in numbers.', tagsAr: ['ميتا', 'جوجل', 'تحليلات'], tagsEn: ['Meta', 'Google', 'Analytics'] },
  { slug: 'social', order: 5, icon: 'i-chat', titleAr: 'السوشيال ميديا', titleEn: 'Social media', descAr: 'حضور ثابت على المنصات، بمحتوى يبني مجتمعًا حول العلامة لا أرقامًا فقط.', descEn: 'A steady presence on the platforms, with content that builds a community, not just reach.', tagsAr: ['خطة محتوى', 'مجتمع', 'تعاونات'], tagsEn: ['Calendar', 'Community', 'Creators'] },
  { slug: 'digital', order: 6, icon: 'i-screen', titleAr: 'المواقع والتجربة', titleEn: 'Digital product', descAr: 'مواقع ومتاجر وتجارب استخدام سريعة، تعمل بسلاسة على أي جهاز.', descEn: 'Sites, stores and product experiences that are fast and feel right on any device.', tagsAr: ['تصميم', 'تطوير', 'تجربة'], tagsEn: ['Design', 'Build', 'UX'] },
];

const SEED_WORK = [
  {
    slug: 'noor', order: 1, clientAr: 'نور', clientEn: 'Noor', category: 'identity', year: '2025', pattern: 'orb',
    palette: ['#e9dfd0', '#b49a72'],
    titleAr: 'هوية نور للعناية بالبشرة', titleEn: 'Noor skincare identity',
    summaryAr: 'علامة عناية بالبشرة تستحق رفوفًا أرقى من الرف الذي كانت عليه.', summaryEn: 'A skincare brand that deserved better shelves than the one it was sitting on.',
    briefAr: 'منتج جيد جدًا، وتغليف يختفي بين المنافسين. المشكلة لم تكن في التركيبة، بل في أن العلامة لم تقل شيئًا عن نفسها.',
    briefEn: 'A very good product behind packaging that disappeared next to competitors.',
    approachAr: 'نظام هوية هادئ بطباعة عربية معاصرة، لوحة ألوان واحدة، وتغليف قابل للتوسّع مع كل إصدار جديد.',
    approachEn: 'A quiet identity system: contemporary Arabic type, one palette, and packaging that extends with every release.',
    results: [
      { value: '+38%', labelAr: 'معدل تكرار الشراء', labelEn: 'Repeat purchase rate' },
      { value: '12', labelAr: 'منتجًا أُعيد تصميمه', labelEn: 'Products redesigned' },
      { value: '3', labelAr: 'أسواق جديدة', labelEn: 'New markets' },
    ],
    tagsAr: ['استراتيجية', 'هوية', 'تغليف'], tagsEn: ['Strategy', 'Identity', 'Packaging'], featured: true,
  },
  {
    slug: 'rewaq', order: 2, clientAr: 'رواق', clientEn: 'Rewaq', category: 'campaign', year: '2025', pattern: 'frame',
    palette: ['#cfd8c9', '#7d8f74'],
    titleAr: 'إطلاق رواق السكني', titleEn: 'Rewaq residential launch',
    summaryAr: 'مشروع سكني في سوق مزدحم، وميزانية إعلانات أقل من نصف المنافسين.', summaryEn: 'A residential project in a crowded market, on half the competitors’ media budget.',
    briefAr: 'سوق مليء بإعلانات «موقع مميز ومساحات واسعة». المشتري لم يعد يصدّق أي منها.',
    briefEn: 'A market full of “prime location, generous space” ads. Buyers had stopped believing any of it.',
    approachAr: 'حوّلنا الحملة من وحدات إلى حياة: فيلم قصير عن يوم كامل في المشروع، ثم صفحة هبوط واحدة واضحة.',
    approachEn: 'We moved the campaign from units to life: a short film about one full day on site, and one clear landing page.',
    results: [
      { value: '4,120', labelAr: 'عميل محتمل مؤهل', labelEn: 'Qualified leads' },
      { value: '18%', labelAr: 'معدل التحويل', labelEn: 'Conversion rate' },
      { value: '6', labelAr: 'أسابيع حتى الإطلاق', labelEn: 'Weeks to launch' },
    ],
    tagsAr: ['استراتيجية', 'حملة', 'فيلم'], tagsEn: ['Strategy', 'Campaign', 'Film'],
  },
  {
    slug: 'halawa', order: 3, clientAr: 'حلاوة', clientEn: 'Halawa', category: 'identity', year: '2024', pattern: 'stripes',
    palette: ['#f0d9a8', '#b07b3a'],
    titleAr: 'حلاوة: أربعون سنة بلغة جديدة', titleEn: 'Halawa: forty years, a new language',
    summaryAr: 'علامة حلويات عمرها أربعون عامًا، ومحتاجة تدخل السوق بلغة اليوم.', summaryEn: 'A forty-year-old sweets brand that needed to enter today’s market.',
    briefAr: 'الاسم معروف، والتغليف قديم، والعميل الأصغر كان يشتري من مكان تاني.',
    briefEn: 'The name was known, the packaging was old, and younger buyers were shopping elsewhere.',
    approachAr: 'أبقينا الاسم والوصفة، وغيّرنا كل شيء حولهما: نظام تغليف للهدايا، طباعة عربية دافئة، وصور منتج موحّدة.',
    approachEn: 'We kept the name and the recipe and changed everything around them.',
    results: [
      { value: '+64%', labelAr: 'مبيعات موسم العيد', labelEn: 'Eid season sales' },
      { value: '9', labelAr: 'محلات جديدة', labelEn: 'New stores' },
      { value: '2', labelAr: 'جائزة تصميم', labelEn: 'Design awards' },
    ],
    tagsAr: ['إعادة تسمية بصرية', 'تغليف', 'متجر'], tagsEn: ['Rebrand', 'Packaging', 'Retail'],
  },
  {
    slug: 'mada', order: 4, clientAr: 'مدى', clientEn: 'Mada', category: 'digital', year: '2026', pattern: 'grid',
    palette: ['#bcd4ff', '#5a7fd6'],
    titleAr: 'مدى: تجربة دفع أوضح', titleEn: 'Mada: a clearer checkout',
    summaryAr: 'تطبيق دفع كان يشرح نفسه أكثر من اللازم، ويفقد المستخدم في كل خطوة زايدة.', summaryEn: 'A payments app that explained itself too much and lost users at every extra step.',
    briefAr: 'أربعون شاشة وسبع خطوات لتحويل واحد. المستخدم يبدأ ويسيب في النص.',
    briefEn: 'Forty screens and seven steps for one transfer. Users started and dropped halfway.',
    approachAr: 'قلّلنا الخطوات من سبع إلى أربع، بنينا نظام تصميم واحد، وأعدنا كتابة كل رسالة خطأ.',
    approachEn: 'We cut seven steps to four, built one design system, and rewrote every error message.',
    results: [
      { value: '4.8', labelAr: 'تقييم المتجر', labelEn: 'Store rating' },
      { value: '-41%', labelAr: 'خطوات الدفع', labelEn: 'Checkout steps' },
      { value: '120k', labelAr: 'مستخدم', labelEn: 'Users' },
    ],
    tagsAr: ['تجربة استخدام', 'نظام تصميم', 'تطوير'], tagsEn: ['UX', 'Design system', 'Build'],
  },
  {
    slug: 'oud', order: 5, clientAr: 'عود', clientEn: 'Oud', category: 'content', year: '2024', pattern: 'wave',
    palette: ['#d9c3a5', '#8a5f3c'],
    titleAr: 'عود: إطلاق أول إصدار', titleEn: 'Oud: first release',
    summaryAr: 'عطور شرقية بمعايير عالمية، ومحتاج حملة إطلاق تحمل الثقل ده.', summaryEn: 'Eastern perfumery at an international standard, needing a launch to match.',
    briefAr: 'منتج فاخر بلا قصة. في سوق العطور، القصة هي الفرق بين زجاجة وهدية.',
    briefEn: 'A luxury product with no story. In fragrance, the story is the difference between a bottle and a gift.',
    approachAr: 'هوية سينمائية، ثلاث أفلام قصيرة عن المكوّنات، وصور منتج على خلفيات حقيقية.',
    approachEn: 'A cinematic identity, three short films about the ingredients, and photography on real surfaces.',
    results: [
      { value: '11', labelAr: 'يومًا حتى نفاد الإصدار', labelEn: 'Days to sell out' },
      { value: '2.3M', labelAr: 'مشاهدة', labelEn: 'Views' },
      { value: '6', labelAr: 'قطع محتوى', labelEn: 'Content pieces' },
    ],
    tagsAr: ['هوية', 'محتوى', 'تصوير'], tagsEn: ['Identity', 'Content', 'Photography'],
  },
  {
    slug: 'sekka', order: 6, clientAr: 'سكة', clientEn: 'Sekka', category: 'campaign', year: '2026', pattern: 'lines',
    palette: ['#c6ff4f', '#2f7d4a'],
    titleAr: 'سكة: من سمعة إلى عملاء', titleEn: 'Sekka: from reputation to pipeline',
    summaryAr: 'شركة لوجستيك معروفة في السوق، لكنها لم تكن تصل لأصحاب القرار.', summaryEn: 'A logistics company everyone in the trade knew, and no procurement director had heard of.',
    briefAr: 'اسم يعرفه التجار، ولا يعرفه مدير سلسلة التوريد. المحتوى كان يتكلم عن الشاحنات.',
    briefEn: 'A name traders knew and procurement teams did not. The content talked about trucks.',
    approachAr: 'حملة أداء موجّهة بالقطاع، مع ثلاث حالات عميل مكتوبة كأرقام، وصفحة تسعير شفافة.',
    approachEn: 'Sector-targeted performance campaigns, three client stories written as numbers, and transparent pricing.',
    results: [
      { value: '-27%', labelAr: 'تكلفة العميل', labelEn: 'Cost per lead' },
      { value: '310', labelAr: 'عميلًا جديدًا', labelEn: 'New clients' },
      { value: '5.1×', labelAr: 'عائد الإنفاق', labelEn: 'Return on spend' },
    ],
    tagsAr: ['أداء', 'محتوى', 'تسعير'], tagsEn: ['Performance', 'Content', 'Pricing'],
  },
];

async function seedKhuta(conn) {
  const { Service, Project } = khutaModels(conn);
  await Service.bulkWrite(
    SEED_SERVICES.map((doc) => ({
      updateOne: { filter: { slug: doc.slug }, update: { $set: doc }, upsert: true },
    }))
  );
  await Project.bulkWrite(
    SEED_WORK.map((doc) => ({
      updateOne: { filter: { slug: doc.slug }, update: { $set: doc }, upsert: true },
    }))
  );
  return { services: SEED_SERVICES.length, projects: SEED_WORK.length };
}

module.exports = {
  models: khutaModels,
  routes: khutaRoutes,
  createRouter,
  seed: seedKhuta,
  SEED_SERVICES,
  SEED_WORK,
};
