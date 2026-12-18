'use strict';

/**
 * مصورة (Masoura) — photography courses API.
 *
 * Drop-in module for the shared instinct-api service:
 *   GET    /api/masoura/courses                 public catalogue
 *   GET    /api/masoura/courses/:slug           one course with its curriculum
 *   POST   /api/masoura/enrollments             enrolment request (public)
 *   GET    /api/masoura/enrollments             owner/admin list
 *   PATCH  /api/masoura/enrollments/:id         owner/admin status change
 *   POST   /api/masoura/gifts                   create a gift + code (public)
 *   GET    /api/masoura/gifts/:code             gift lookup (public)
 *   POST   /api/masoura/gifts/:code/redeem      use a gift code (public)
 *   GET    /api/masoura/gifts                   owner/admin list
 *   POST   /api/masoura/subscribe               newsletter (public)
 *   GET    /api/masoura/testimonials            approved testimonials
 *   POST   /api/masoura/testimonials            owner/admin add
 *   GET    /api/masoura/stats                   public counters
 *
 * Mounting (three lines, in the shared service):
 *   db.js     APPS = [..., 'masoura']
 *   models.js const masouraModels = require('./masoura').models;  BUILDERS.masoura = masouraModels;
 *   routes.js const masouraRoutes = require('./masoura').routes;  BUILDERS.masoura = masouraRoutes;
 */

const express = require('express');
const mongoose = require('mongoose');

const { Schema } = mongoose;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = /^\+?[0-9]{9,15}$/;

/* ------------------------------- models ------------------------------- */

function models(conn) {
  const Localized = new Schema(
    { ar: { type: String, default: '', trim: true, maxlength: 600 }, en: { type: String, default: '', trim: true, maxlength: 600 } },
    { _id: false }
  );

  const Lesson = new Schema(
    {
      title: { type: Localized, default: () => ({}) },
      mins: { type: Number, default: 0, min: 0, max: 600 },
      free: { type: Boolean, default: false }
    },
    { _id: false }
  );

  const Module = new Schema(
    {
      title: { type: Localized, default: () => ({}) },
      lessons: { type: [Lesson], default: [] }
    },
    { _id: false }
  );

  const Course = conn.model(
    'Course',
    new Schema(
      {
        slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
        title: { type: Localized, required: true },
        summary: { type: Localized, default: () => ({}) },
        level: { type: Localized, default: () => ({}) },
        discipline: { type: Localized, default: () => ({}) },
        alt: { type: Localized, default: () => ({}) },
        price: { type: Number, required: true, min: 0 },
        oldPrice: { type: Number, default: 0, min: 0 },
        lessonsCount: { type: Number, default: 0, min: 0 },
        minutes: { type: Number, default: 0, min: 0 },
        modules: { type: [Module], default: [] },
        outcomes: {
          type: new Schema({ ar: { type: [String], default: [] }, en: { type: [String], default: [] } }, { _id: false }),
          default: () => ({})
        },
        art: { type: String, default: 'art-1' },
        tag: { type: Localized, default: () => ({}) },
        featured: { type: Boolean, default: false },
        published: { type: Boolean, default: true },
        order: { type: Number, default: 0 }
      },
      { timestamps: true }
    )
  );
  Course.schema.index({ published: 1, order: 1 });

  const Enrollment = conn.model(
    'Enrollment',
    new Schema(
      {
        courseSlug: { type: String, required: true, trim: true, lowercase: true, index: true },
        name: { type: String, required: true, trim: true, maxlength: 120 },
        email: { type: String, required: true, trim: true, lowercase: true, maxlength: 160 },
        phone: { type: String, required: true, trim: true, maxlength: 20 },
        note: { type: String, default: '', trim: true, maxlength: 1000 },
        paymentMethod: { type: String, enum: ['vodafone', 'bank', 'card'], default: 'vodafone' },
        locale: { type: String, enum: ['ar', 'en'], default: 'ar' },
        status: { type: String, enum: ['pending', 'confirmed', 'cancelled', 'completed'], default: 'pending' },
        reference: { type: String, required: true, unique: true, trim: true },
        amount: { type: Number, default: 0, min: 0 },
        paid: { type: Boolean, default: false },
        source: { type: String, default: 'web' }
      },
      { timestamps: true }
    )
  );
  Enrollment.schema.index({ email: 1, courseSlug: 1, createdAt: -1 });

  const Gift = conn.model(
    'Gift',
    new Schema(
      {
        code: { type: String, required: true, unique: true, trim: true, uppercase: true },
        courseSlug: { type: String, required: true, trim: true, lowercase: true },
        recipientName: { type: String, required: true, trim: true, maxlength: 120 },
        recipientEmail: { type: String, required: true, trim: true, lowercase: true, maxlength: 160 },
        senderName: { type: String, required: true, trim: true, maxlength: 120 },
        senderEmail: { type: String, required: true, trim: true, lowercase: true, maxlength: 160 },
        message: { type: String, default: '', trim: true, maxlength: 600 },
        deliverAt: { type: Date, default: Date.now },
        amount: { type: Number, default: 0, min: 0 },
        locale: { type: String, enum: ['ar', 'en'], default: 'ar' },
        status: { type: String, enum: ['created', 'sent', 'redeemed', 'expired'], default: 'created' },
        redeemedAt: { type: Date, default: null }
      },
      { timestamps: true }
    )
  );

  const Subscriber = conn.model(
    'Subscriber',
    new Schema(
      {
        email: { type: String, required: true, unique: true, trim: true, lowercase: true, maxlength: 160 },
        locale: { type: String, enum: ['ar', 'en'], default: 'ar' },
        source: { type: String, default: 'home' },
        active: { type: Boolean, default: true }
      },
      { timestamps: true }
    )
  );

  const Testimonial = conn.model(
    'Testimonial',
    new Schema(
      {
        name: { type: Localized, default: () => ({}) },
        courseSlug: { type: String, default: '', trim: true, lowercase: true },
        city: { type: Localized, default: () => ({}) },
        rating: { type: Number, default: 5, min: 1, max: 5 },
        quote: { type: Localized, default: () => ({}) },
        approved: { type: Boolean, default: false }
      },
      { timestamps: true }
    )
  );

  return { Course, Enrollment, Gift, Subscriber, Testimonial };
}

/* ------------------------------- helpers ------------------------------- */

function asyncHandler(fn) {
  return function wrapped(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function fail(res, status, error, message) {
  return res.status(status).json({ error: error, message: message });
}

function clean(value, max) {
  return String(value == null ? '' : value).trim().slice(0, max || 240);
}

function reference(prefix, size) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < size; i += 1) out += alphabet[Math.floor(Math.random() * alphabet.length)];
  return prefix + out;
}

function pagination(req, fallback) {
  const limit = Math.min(Math.max(Number(req.query.limit) || fallback, 1), 100);
  const page = Math.max(Number(req.query.page) || 1, 1);
  return { limit, page, skip: (page - 1) * limit };
}

/* ------------------------------- routes ------------------------------- */

function routes(models) {
  const { Course, Enrollment, Gift, Subscriber, Testimonial } = models;
  const router = express.Router();

  // The shared service owns authentication; this module only needs the guard.
  let requireAuth = null;
  let requireRole = null;
  try {
    const auth = require('./auth');
    requireAuth = auth.requireAuth ? auth.requireAuth('masoura', models) : null;
    requireRole = auth.requireRole || null;
  } catch (err) {
    requireAuth = null;
  }
  const guard = requireAuth || function (req, res, next) { next(); };

  router.get('/courses', asyncHandler(async (req, res) => {
    const courses = await Course.find({ published: true }).sort({ order: 1, createdAt: 1 }).lean();
    res.json({ courses });
  }));

  router.get('/courses/:slug', asyncHandler(async (req, res) => {
    const course = await Course.findOne({ slug: String(req.params.slug).toLowerCase(), published: true }).lean();
    if (!course) return fail(res, 404, 'not_found', 'Course not found');
    res.json({ course });
  }));

  router.post('/enrollments', asyncHandler(async (req, res) => {
    const body = req.body || {};
    const name = clean(body.name, 120);
    const email = clean(body.email, 160).toLowerCase();
    const phone = clean(body.phone, 20).replace(/[\s-]/g, '');
    const courseSlug = clean(body.courseSlug, 80).toLowerCase();

    if (name.length < 2) return fail(res, 422, 'invalid_name', 'Name is required');
    if (!EMAIL.test(email)) return fail(res, 422, 'invalid_email', 'A valid email is required');
    if (!PHONE.test(phone)) return fail(res, 422, 'invalid_phone', 'A valid phone number is required');
    const course = await Course.findOne({ slug: courseSlug, published: true }).lean();
    if (!course) return fail(res, 422, 'unknown_course', 'That course does not exist');

    const enrollment = await Enrollment.create({
      courseSlug,
      name,
      email,
      phone,
      note: clean(body.note, 1000),
      paymentMethod: ['vodafone', 'bank', 'card'].indexOf(body.paymentMethod) > -1 ? body.paymentMethod : 'vodafone',
      locale: body.locale === 'en' ? 'en' : 'ar',
      amount: course.price,
      reference: reference('MS-', 6)
    });

    res.status(201).json({ enrollment });
  }));

  router.get('/enrollments', guard, asyncHandler(async (req, res) => {
    const { limit, skip } = pagination(req, 30);
    const filter = {};
    if (req.query.status) filter.status = String(req.query.status);
    if (req.query.course) filter.courseSlug = String(req.query.course).toLowerCase();
    const [enrollments, total] = await Promise.all([
      Enrollment.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Enrollment.countDocuments(filter)
    ]);
    res.json({ enrollments, total });
  }));

  router.patch('/enrollments/:id', guard, asyncHandler(async (req, res) => {
    const patch = {};
    if (req.body && req.body.status) {
      if (['pending', 'confirmed', 'cancelled', 'completed'].indexOf(req.body.status) === -1) {
        return fail(res, 422, 'invalid_status', 'Unknown status');
      }
      patch.status = req.body.status;
    }
    if (req.body && typeof req.body.paid === 'boolean') patch.paid = req.body.paid;
    const enrollment = await Enrollment.findByIdAndUpdate(req.params.id, { $set: patch }, { new: true });
    if (!enrollment) return fail(res, 404, 'not_found', 'Enrollment not found');
    res.json({ enrollment });
  }));

  router.post('/gifts', asyncHandler(async (req, res) => {
    const body = req.body || {};
    const courseSlug = clean(body.courseSlug, 80).toLowerCase();
    const recipientName = clean(body.recipientName, 120);
    const recipientEmail = clean(body.recipientEmail, 160).toLowerCase();
    const senderName = clean(body.senderName, 120);
    const senderEmail = clean(body.senderEmail, 160).toLowerCase();

    if (!recipientName) return fail(res, 422, 'invalid_recipient', 'Recipient name is required');
    if (!EMAIL.test(recipientEmail)) return fail(res, 422, 'invalid_recipient_email', 'Recipient email is invalid');
    if (!senderName) return fail(res, 422, 'invalid_sender', 'Sender name is required');
    if (!EMAIL.test(senderEmail)) return fail(res, 422, 'invalid_sender_email', 'Sender email is invalid');

    const course = await Course.findOne({ slug: courseSlug, published: true }).lean();
    if (!course) return fail(res, 422, 'unknown_course', 'That course does not exist');

    const deliverAt = body.deliverAt ? new Date(body.deliverAt) : new Date();
    const gift = await Gift.create({
      code: reference('MSR-', 4) + '-' + reference('', 4),
      courseSlug,
      recipientName,
      recipientEmail,
      senderName,
      senderEmail,
      message: clean(body.message, 600),
      deliverAt: isNaN(deliverAt.getTime()) ? new Date() : deliverAt,
      amount: course.price,
      locale: body.locale === 'en' ? 'en' : 'ar'
    });

    res.status(201).json({ gift });
  }));

  router.get('/gifts/:code', asyncHandler(async (req, res) => {
    const gift = await Gift.findOne({ code: String(req.params.code).toUpperCase() }).lean();
    if (!gift) return fail(res, 404, 'not_found', 'Gift not found');
    res.json({
      gift: {
        code: gift.code,
        courseSlug: gift.courseSlug,
        recipientName: gift.recipientName,
        message: gift.message,
        status: gift.status,
        deliverAt: gift.deliverAt
      }
    });
  }));

  router.post('/gifts/:code/redeem', asyncHandler(async (req, res) => {
    const code = String(req.params.code).toUpperCase();
    const gift = await Gift.findOne({ code });
    if (!gift) return fail(res, 404, 'not_found', 'Gift not found');
    if (gift.status === 'redeemed') return fail(res, 409, 'already_redeemed', 'This gift has already been used');
    if (gift.status === 'expired') return fail(res, 410, 'expired', 'This gift has expired');
    gift.status = 'redeemed';
    gift.redeemedAt = new Date();
    await gift.save();
    res.json({ gift: { code: gift.code, courseSlug: gift.courseSlug, status: gift.status, redeemedAt: gift.redeemedAt } });
  }));

  router.get('/gifts', guard, asyncHandler(async (req, res) => {
    const { limit, skip } = pagination(req, 30);
    const [gifts, total] = await Promise.all([
      Gift.find({}).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Gift.countDocuments({})
    ]);
    res.json({ gifts, total });
  }));

  router.post('/subscribe', asyncHandler(async (req, res) => {
    const email = clean(req.body && req.body.email, 160).toLowerCase();
    if (!EMAIL.test(email)) return fail(res, 422, 'invalid_email', 'A valid email is required');
    const subscriber = await Subscriber.findOneAndUpdate(
      { email },
      { $set: { active: true, locale: req.body.locale === 'en' ? 'en' : 'ar', source: clean(req.body.source, 40) || 'home' } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
    res.status(201).json({ subscriber: { email: subscriber.email, active: subscriber.active } });
  }));

  router.get('/testimonials', asyncHandler(async (req, res) => {
    const filter = { approved: true };
    if (req.query.course) filter.courseSlug = String(req.query.course).toLowerCase();
    const testimonials = await Testimonial.find(filter).sort({ createdAt: -1 }).limit(50).lean();
    res.json({ testimonials });
  }));

  router.post('/testimonials', guard, asyncHandler(async (req, res) => {
    const body = req.body || {};
    const testimonial = await Testimonial.create({
      name: { ar: clean(body.name, 120), en: clean(body.nameEn || body.name, 120) },
      courseSlug: clean(body.courseSlug, 80).toLowerCase(),
      city: { ar: clean(body.city, 80), en: clean(body.cityEn || body.city, 80) },
      rating: Math.min(Math.max(Number(body.rating) || 5, 1), 5),
      quote: { ar: clean(body.quote, 600), en: clean(body.quoteEn || body.quote, 600) },
      approved: Boolean(body.approved)
    });
    res.status(201).json({ testimonial });
  }));

  router.get('/stats', asyncHandler(async (req, res) => {
    const [courses, enrollments, confirmed, gifts, subscribers] = await Promise.all([
      Course.countDocuments({ published: true }),
      Enrollment.countDocuments({}),
      Enrollment.countDocuments({ status: { $in: ['confirmed', 'completed'] } }),
      Gift.countDocuments({}),
      Subscriber.countDocuments({ active: true })
    ]);
    res.json({ stats: { courses, enrollments, confirmed, gifts, subscribers } });
  }));

  return router;
}

/* -------------------------------- seed -------------------------------- */

const SEED_COURSES = [
  {
    "slug": "basics",
    "title": {
      "ar": "أساسيات التصوير",
      "en": "Photography Foundations"
    },
    "summary": {
      "ar": "من أول مرة تمسكين فيها الكاميرا إلى صورة تعرفين بالضبط لماذا نجحت. التعريض، العدسات، التكوين، والضوء الطبيعي، في أربع وحدات عملية.",
      "en": "From the first time you hold a camera to a photograph you can explain. Exposure, lenses, composition and natural light, in four practical modules."
    },
    "level": {
      "ar": "مبتدئة",
      "en": "Beginner"
    },
    "discipline": {
      "ar": "تصوير البورتريه",
      "en": "Portrait photography"
    },
    "price": 1200,
    "oldPrice": 0,
    "lessonsCount": 13,
    "minutes": 252,
    "modules": [
      {
        "title": {
          "ar": "الكاميرا والتعريض",
          "en": "Camera and exposure"
        },
        "lessons": [
          {
            "title": {
              "ar": "أجزاء الكاميرا التي تهمّك فعلًا",
              "en": "The parts of a camera that actually matter"
            },
            "mins": 14,
            "free": true
          },
          {
            "title": {
              "ar": "الفتحة وعمق الميدان",
              "en": "Aperture and depth of field"
            },
            "mins": 21,
            "free": false
          },
          {
            "title": {
              "ar": "سرعة الغالق والحركة",
              "en": "Shutter speed and movement"
            },
            "mins": 18,
            "free": false
          },
          {
            "title": {
              "ar": "الحساسية والضجيج",
              "en": "ISO and noise"
            },
            "mins": 15,
            "free": false
          },
          {
            "title": {
              "ar": "مثلث التعريض بالتطبيق",
              "en": "The exposure triangle, in practice"
            },
            "mins": 26,
            "free": false
          }
        ]
      },
      {
        "title": {
          "ar": "العدسات والتكوين",
          "en": "Lenses and composition"
        },
        "lessons": [
          {
            "title": {
              "ar": "أنواع العدسات ومتى تستخدمينها",
              "en": "Lens types and when to use each"
            },
            "mins": 19,
            "free": false
          },
          {
            "title": {
              "ar": "قاعدة الأثلاث وخطوط التوجيه",
              "en": "Thirds and leading lines"
            },
            "mins": 16,
            "free": false
          },
          {
            "title": {
              "ar": "الإطار والمساحة السلبية",
              "en": "Framing and negative space"
            },
            "mins": 14,
            "free": false
          },
          {
            "title": {
              "ar": "سبعة أخطاء تكوين شائعة",
              "en": "Seven composition mistakes"
            },
            "mins": 15,
            "free": false
          }
        ]
      },
      {
        "title": {
          "ar": "الضوء والمشروع",
          "en": "Light and the final project"
        },
        "lessons": [
          {
            "title": {
              "ar": "الضوء الطبيعي داخل البيت",
              "en": "Natural light indoors"
            },
            "mins": 22,
            "free": false
          },
          {
            "title": {
              "ar": "الساعة الذهبية والضوء الصلب",
              "en": "Golden hour and hard light"
            },
            "mins": 18,
            "free": false
          },
          {
            "title": {
              "ar": "تعديل سريع في Lightroom",
              "en": "A fast edit in Lightroom"
            },
            "mins": 24,
            "free": false
          },
          {
            "title": {
              "ar": "مشروع: خمس صور بفكرة واحدة",
              "en": "Project: five photographs, one idea"
            },
            "mins": 30,
            "free": false
          }
        ]
      }
    ],
    "outcomes": {
      "ar": [
        "تتحكمين في الفتحة وسرعة الغالق والحساسية بثقة",
        "تختارين العدسة المناسبة لكل نوع تصوير",
        "تبنين الصورة على قرار واضح لا على الحظ",
        "تعالجين صورك الأساسية في Lightroom"
      ],
      "en": [
        "Control aperture, shutter and ISO with confidence",
        "Choose the right lens for each kind of photograph",
        "Build an image on decisions, not luck",
        "Do your own basic edits in Lightroom"
      ]
    },
    "art": "basics",
    "alt": {
      "ar": "مصوّرة تحمل كاميرا بين يديها في ضوء النهار",
      "en": "A woman holding a camera in daylight"
    },
    "tag": {
      "ar": "الأساس لكل دورة",
      "en": "The base for every course"
    },
    "featured": true
  },
  {
    "slug": "products",
    "title": {
      "ar": "تصوير المنتجات",
      "en": "Product Photography"
    },
    "summary": {
      "ar": "صورة المنتج هي بائعك الصامت. تجهيز الخلفية، الإضاءة الناعمة، والتعديل الذي يجعل المنتج يبدو كما هو في الحقيقة، لا أفضل ولا أسوأ.",
      "en": "The product photograph is the salesperson that never sleeps. Backgrounds, soft light, and the edit that keeps a product looking like itself."
    },
    "level": {
      "ar": "متوسطة",
      "en": "Intermediate"
    },
    "discipline": {
      "ar": "تصوير المنتجات والأطعمة",
      "en": "Product and food photography"
    },
    "price": 1800,
    "oldPrice": 0,
    "lessonsCount": 10,
    "minutes": 190,
    "modules": [
      {
        "title": {
          "ar": "قبل التصوير",
          "en": "Before the shoot"
        },
        "lessons": [
          {
            "title": {
              "ar": "اختيار الخلفية واللون",
              "en": "Choosing the background and its colour"
            },
            "mins": 15,
            "free": true
          },
          {
            "title": {
              "ar": "تجهيز المنتج وتنظيفه",
              "en": "Preparing and cleaning the product"
            },
            "mins": 12,
            "free": false
          },
          {
            "title": {
              "ar": "ركن تصوير في متر مربع",
              "en": "A shooting corner in one square metre"
            },
            "mins": 20,
            "free": false
          }
        ]
      },
      {
        "title": {
          "ar": "الإضاءة",
          "en": "Lighting"
        },
        "lessons": [
          {
            "title": {
              "ar": "إضاءة ناعمة بقطعتين",
              "en": "Soft light with two lights"
            },
            "mins": 24,
            "free": false
          },
          {
            "title": {
              "ar": "عزل الخلفية الأبيض",
              "en": "Clean white background"
            },
            "mins": 18,
            "free": false
          },
          {
            "title": {
              "ar": "الزجاج والسطوح اللامعة",
              "en": "Glass and glossy surfaces"
            },
            "mins": 22,
            "free": false
          },
          {
            "title": {
              "ar": "الظل الذي يبيع",
              "en": "The shadow that sells"
            },
            "mins": 16,
            "free": false
          }
        ]
      },
      {
        "title": {
          "ar": "التعديل والتسليم",
          "en": "Editing and delivery"
        },
        "lessons": [
          {
            "title": {
              "ar": "تصحيح اللون في Lightroom",
              "en": "Colour correction in Lightroom"
            },
            "mins": 21,
            "free": false
          },
          {
            "title": {
              "ar": "القص والمقاسات للمتاجر",
              "en": "Cropping and sizes for shops"
            },
            "mins": 14,
            "free": false
          },
          {
            "title": {
              "ar": "مشروع: ثلاثة منتجات بثلاث حالات",
              "en": "Project: three products, three states"
            },
            "mins": 28,
            "free": false
          }
        ]
      }
    ],
    "outcomes": {
      "ar": [
        "تجهيز ركن تصوير صغير في متر مربع",
        "إضاءة ناعمة بقطعتين فقط",
        "تصوير الزجاج والسطوح اللامعة بلا انعكاسات مزعجة",
        "تسليم صور بمقاسات المتاجر"
      ],
      "en": [
        "Build a small shooting corner in one square metre",
        "Soft light with two lights only",
        "Photograph glass and shiny surfaces without ugly reflections",
        "Deliver files in shop-ready sizes"
      ]
    },
    "art": "products",
    "alt": {
      "ar": "زجاجات مستحضرات تجميل داكنة على سطح رخامي فاتح",
      "en": "Dark cosmetic bottles on a pale marble surface"
    },
    "tag": {
      "ar": "لأصحاب المتاجر",
      "en": "For shop owners"
    },
    "featured": true
  },
  {
    "slug": "phone",
    "title": {
      "ar": "التصوير بالهاتف",
      "en": "Phone Photography"
    },
    "summary": {
      "ar": "الهاتف في يدك أداة كاملة إن عرفت كيف تستخدمينها: إعدادات، ضوء متاح، تكوين سريع، وتعديل يمنح صورك شخصية.",
      "en": "The phone in your hand is a complete tool once you know how to use it: settings, available light, fast composition, and an edit with a point of view."
    },
    "level": {
      "ar": "كل المستويات",
      "en": "All levels"
    },
    "discipline": {
      "ar": "التصوير بالهاتف",
      "en": "Phone photography"
    },
    "price": 750,
    "oldPrice": 0,
    "lessonsCount": 9,
    "minutes": 138,
    "modules": [
      {
        "title": {
          "ar": "قبل أن تضغطي",
          "en": "Before you press"
        },
        "lessons": [
          {
            "title": {
              "ar": "ما تخفيه كاميرا هاتفك",
              "en": "What your phone camera hides"
            },
            "mins": 12,
            "free": true
          },
          {
            "title": {
              "ar": "الإعدادات اليدوية في الهاتف",
              "en": "Manual settings on a phone"
            },
            "mins": 18,
            "free": false
          },
          {
            "title": {
              "ar": "تنظيف العدسة والثبات",
              "en": "A clean lens, a steady hand"
            },
            "mins": 8,
            "free": false
          }
        ]
      },
      {
        "title": {
          "ar": "الضوء والتكوين",
          "en": "Light and composition"
        },
        "lessons": [
          {
            "title": {
              "ar": "الضوء من النافذة",
              "en": "Window light"
            },
            "mins": 16,
            "free": false
          },
          {
            "title": {
              "ar": "الظل والصورة الواحدة",
              "en": "Shadow, and the single frame"
            },
            "mins": 14,
            "free": false
          },
          {
            "title": {
              "ar": "التكوين السريع في الشارع",
              "en": "Fast composition on the street"
            },
            "mins": 15,
            "free": false
          }
        ]
      },
      {
        "title": {
          "ar": "التعديل والنشر",
          "en": "Editing and publishing"
        },
        "lessons": [
          {
            "title": {
              "ar": "تطبيقات التعديل المجانية",
              "en": "Free editing apps"
            },
            "mins": 17,
            "free": false
          },
          {
            "title": {
              "ar": "ألوان متناسقة لكل حساب",
              "en": "One palette across an account"
            },
            "mins": 13,
            "free": false
          },
          {
            "title": {
              "ar": "مشروع: أسبوع بصور الهاتف",
              "en": "Project: one week, phone only"
            },
            "mins": 25,
            "free": false
          }
        ]
      }
    ],
    "outcomes": {
      "ar": [
        "تستخدمين الإعدادات اليدوية في هاتفك",
        "تقرأين الضوء المتاح قبل أن ترفعي الهاتف",
        "تركّبين صورة في ثانيتين داخل زحمة",
        "تعدّلين على الهاتف بألوان متناسقة"
      ],
      "en": [
        "Use the manual settings on your phone",
        "Read the light before you raise the phone",
        "Compose in two seconds in a crowd",
        "Edit on the phone with colours that hold together"
      ]
    },
    "art": "phone",
    "alt": {
      "ar": "امرأة تصوّر بهاتفها بين الأشجار",
      "en": "A woman photographing with her phone among trees"
    },
    "tag": {
      "ar": "ابدئي من هنا",
      "en": "Start here"
    },
    "featured": true
  },
  {
    "slug": "portrait",
    "title": {
      "ar": "تصوير البورتريه",
      "en": "Portrait Photography"
    },
    "summary": {
      "ar": "الوجه ليس صورة فقط، بل حوار. قراءة الضوء على الوجه، توجيه من أمامك بهدوء، واختيار العدسة التي تُنصف ملامحها.",
      "en": "A face is not only a picture, it is a conversation. Reading light on a face, directing the person in front of you calmly, and choosing the lens that is fair to them."
    },
    "level": {
      "ar": "متوسطة",
      "en": "Intermediate"
    },
    "discipline": {
      "ar": "تصوير البورتريه",
      "en": "Portrait photography"
    },
    "price": 2100,
    "oldPrice": 0,
    "lessonsCount": 9,
    "minutes": 183,
    "modules": [
      {
        "title": {
          "ar": "الضوء على الوجه",
          "en": "Light on a face"
        },
        "lessons": [
          {
            "title": {
              "ar": "أنماط الإضاءة الأربعة",
              "en": "The four lighting patterns"
            },
            "mins": 22,
            "free": true
          },
          {
            "title": {
              "ar": "الضوء الناعم والصلب",
              "en": "Soft light and hard light"
            },
            "mins": 18,
            "free": false
          },
          {
            "title": {
              "ar": "العاكس في البورتريه",
              "en": "The reflector in portraiture"
            },
            "mins": 15,
            "free": false
          }
        ]
      },
      {
        "title": {
          "ar": "الإدارة والتوجيه",
          "en": "Directing people"
        },
        "lessons": [
          {
            "title": {
              "ar": "كيف تهدّئين من أمامك",
              "en": "Calming the person in front of you"
            },
            "mins": 20,
            "free": false
          },
          {
            "title": {
              "ar": "الوضعيات التي تعمل دائمًا",
              "en": "Poses that always work"
            },
            "mins": 17,
            "free": false
          },
          {
            "title": {
              "ar": "العدسة والبعد المناسب",
              "en": "The right lens and distance"
            },
            "mins": 16,
            "free": false
          }
        ]
      },
      {
        "title": {
          "ar": "المعالجة",
          "en": "Retouching"
        },
        "lessons": [
          {
            "title": {
              "ar": "لون البشرة الطبيعي",
              "en": "Natural skin colour"
            },
            "mins": 24,
            "free": false
          },
          {
            "title": {
              "ar": "التعديل الذي لا يُلاحظ",
              "en": "Retouching nobody notices"
            },
            "mins": 19,
            "free": false
          },
          {
            "title": {
              "ar": "مشروع: ثلاث جلسات قصيرة",
              "en": "Project: three short sessions"
            },
            "mins": 32,
            "free": false
          }
        ]
      }
    ],
    "outcomes": {
      "ar": [
        "إضاءة وجه بأربعة أنماط مختلفة",
        "توجيه الجالسة بثقة وبلا إحراج",
        "اختيار العدسة والبعد الذي يناسب الوجه",
        "معالجة البشرة دون أن تفقد طبيعتها"
      ],
      "en": [
        "Light a face in four different patterns",
        "Direct someone with confidence and without embarrassment",
        "Choose the lens and distance that suit a face",
        "Retouch skin without losing it"
      ]
    },
    "art": "portrait",
    "alt": {
      "ar": "بورتريه لامرأة بضوء النافذة الناعم",
      "en": "A portrait of a woman in soft window light"
    },
    "tag": {
      "ar": "بورتريه طبيعي",
      "en": "Natural portraits"
    },
    "featured": false
  },
  {
    "slug": "food",
    "title": {
      "ar": "تصوير الأطعمة",
      "en": "Food Photography"
    },
    "summary": {
      "ar": "الطعام يُصوَّر بالضوء والتفاصيل. من الطبق الساخن إلى الكيكة، كيف تجعلين الصورة تُشعر بالطعم قبل أن تُرى.",
      "en": "Food is photographed with light and detail. From a hot plate to a cake, how to make a photograph taste of something."
    },
    "level": {
      "ar": "متوسطة",
      "en": "Intermediate"
    },
    "discipline": {
      "ar": "تصوير المنتجات والأطعمة",
      "en": "Product and food photography"
    },
    "price": 1600,
    "oldPrice": 0,
    "lessonsCount": 9,
    "minutes": 158,
    "modules": [
      {
        "title": {
          "ar": "التنسيق",
          "en": "Styling"
        },
        "lessons": [
          {
            "title": {
              "ar": "اختيار الطبق والخلفية",
              "en": "Choosing the plate and background"
            },
            "mins": 16,
            "free": true
          },
          {
            "title": {
              "ar": "الأقمشة والأدوات",
              "en": "Cloth and props"
            },
            "mins": 14,
            "free": false
          },
          {
            "title": {
              "ar": "التنسيق الذي لا يبدو مرتّبًا زيادة",
              "en": "Styling that does not look arranged"
            },
            "mins": 18,
            "free": false
          }
        ]
      },
      {
        "title": {
          "ar": "الضوء",
          "en": "Light"
        },
        "lessons": [
          {
            "title": {
              "ar": "الضوء الجانبي من النافذة",
              "en": "Side light from a window"
            },
            "mins": 20,
            "free": false
          },
          {
            "title": {
              "ar": "العاكس الأسود والظل",
              "en": "The black card and shadow"
            },
            "mins": 15,
            "free": false
          },
          {
            "title": {
              "ar": "تصوير الحركة والبخار",
              "en": "Movement and steam"
            },
            "mins": 17,
            "free": false
          }
        ]
      },
      {
        "title": {
          "ar": "التعديل",
          "en": "Editing"
        },
        "lessons": [
          {
            "title": {
              "ar": "توازن الأبيض في الطعام",
              "en": "White balance for food"
            },
            "mins": 18,
            "free": false
          },
          {
            "title": {
              "ar": "لون دافئ بلا مبالغة",
              "en": "Warm colour without exaggeration"
            },
            "mins": 14,
            "free": false
          },
          {
            "title": {
              "ar": "مشروع: قائمة مصغّرة",
              "en": "Project: a small menu"
            },
            "mins": 26,
            "free": false
          }
        ]
      }
    ],
    "outcomes": {
      "ar": [
        "إضاءة جانبية تُظهر ملمس الطعام",
        "تنسيق الطبق والخلفية بلا تكلف",
        "تصوير الحركة والبخار",
        "تعديل دافئ يبدو طبيعيًا"
      ],
      "en": [
        "Side light that shows texture",
        "Styling a plate and background without fuss",
        "Capture movement and steam",
        "A warm edit that still looks real"
      ]
    },
    "art": "food",
    "alt": {
      "ar": "مائدة فطور مصوّرة من أعلى بأطباق وأكواب",
      "en": "A brunch table photographed from above"
    },
    "tag": {
      "ar": "للمطاعم والحلويات",
      "en": "For cafés and bakers"
    },
    "featured": false
  },
  {
    "slug": "studio",
    "title": {
      "ar": "الإضاءة في الاستوديو",
      "en": "Studio Lighting"
    },
    "summary": {
      "ar": "من فلاش واحد إلى ثلاثة: كيف تبني إضاءة استوديو كاملة، تتحكم في الظل بدقة، وتُخرج الصورة جاهزة للعميل.",
      "en": "From one flash to three: build a full studio lighting setup, control shadow precisely, and hand a client a finished file."
    },
    "level": {
      "ar": "متقدمة",
      "en": "Advanced"
    },
    "discipline": {
      "ar": "إضاءة الاستوديو",
      "en": "Studio lighting"
    },
    "price": 2400,
    "oldPrice": 0,
    "lessonsCount": 9,
    "minutes": 206,
    "modules": [
      {
        "title": {
          "ar": "الأساسيات",
          "en": "Fundamentals"
        },
        "lessons": [
          {
            "title": {
              "ar": "الفلاش ووحدات القياس",
              "en": "Flash and units of light"
            },
            "mins": 24,
            "free": true
          },
          {
            "title": {
              "ar": "المشغّل والسرعة المتزامنة",
              "en": "Triggers and sync speed"
            },
            "mins": 18,
            "free": false
          },
          {
            "title": {
              "ar": "الفلاش في الهواء الطلق",
              "en": "Flash outdoors"
            },
            "mins": 22,
            "free": false
          }
        ]
      },
      {
        "title": {
          "ar": "الإضاءة المتعددة",
          "en": "Multiple lights"
        },
        "lessons": [
          {
            "title": {
              "ar": "إضاءة بقطعتين",
              "en": "Two-light setups"
            },
            "mins": 26,
            "free": false
          },
          {
            "title": {
              "ar": "إضاءة بثلاث قطع",
              "en": "Three-light setups"
            },
            "mins": 28,
            "free": false
          },
          {
            "title": {
              "ar": "الخلفية واللون",
              "en": "Background and colour"
            },
            "mins": 20,
            "free": false
          }
        ]
      },
      {
        "title": {
          "ar": "الإنتاج",
          "en": "Production"
        },
        "lessons": [
          {
            "title": {
              "ar": "تخطيط الجلسة",
              "en": "Planning a session"
            },
            "mins": 16,
            "free": false
          },
          {
            "title": {
              "ar": "التعامل مع العميل",
              "en": "Working with the client"
            },
            "mins": 18,
            "free": false
          },
          {
            "title": {
              "ar": "مشروع: سلسلة منتجات كاملة",
              "en": "Project: a full product series"
            },
            "mins": 34,
            "free": false
          }
        ]
      }
    ],
    "outcomes": {
      "ar": [
        "تشغيل الفلاش والتحكم في قوته",
        "بناء إضاءة بقطعتين وثلاث قطع",
        "قياس الضوء وقراءة النتائج",
        "خلفيات وألوان استوديو متسقة"
      ],
      "en": [
        "Fire a flash and control its power",
        "Build two-light and three-light setups",
        "Meter light and read the result",
        "Consistent studio backgrounds and colour"
      ]
    },
    "art": "studio",
    "alt": {
      "ar": "ركن استوديو بإضاءة صوفت بوكس",
      "en": "A studio corner with softbox lighting"
    },
    "tag": {
      "ar": "متقدم",
      "en": "Advanced"
    },
    "featured": false
  }
];

async function seed(models) {
  const { Course } = models;
  await Promise.all(SEED_COURSES.map((course, index) => Course.findOneAndUpdate(
    { slug: course.slug },
    {
      $set: Object.assign({}, course, { order: index, published: true }),
      // the old seed carried a person's name on every course; a re-seed must remove it, not just stop writing it
      $unset: { instructor: '', instructorName: '' }
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  )));
  return { courses: SEED_COURSES.length };
}

module.exports = { models, routes, seed, SEED_COURSES };
