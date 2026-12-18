'use strict';

/**
 * BODRIN — API for the coffee roastery site (products, brew recipes, orders, quiz).
 *
 * Drop this file at the root of the shared Node service and wire it in three
 * places, next to wird / devvault / dukkan / masr:
 *
 *   1. db.js     const APPS = ['wird', 'devvault', 'dukkan', 'masr', 'bodrin'];
 *   2. models.js const BUILDERS = { ..., bodrin: require('./bodrin').models };
 *   3. routes.js const BUILDERS = { ..., bodrin: require('./bodrin').routes };
 *
 * That mounts the API at /api/bodrin on its own `bodrin` database, with the
 * service's existing JWT auth (requireAuth('bodrin', models) + requireRole).
 * Seed the catalog once:  node -e "require('./bodrin').seed(require('./models')('bodrin', require('./db').connection('bodrin'))).then(()=>process.exit(0))"
 *
 * Front end expects:  https://<service-host>/api/bodrin
 */

const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');

const { Schema } = mongoose;
const { ObjectId } = Schema.Types;

/* ------------------------------- constants ------------------------------- */

const CURRENCY = 'EGP';
const DELIVERY_FEE = 25;        // EGP, flat inside Cairo
const FREE_DELIVERY_OVER = 300; // EGP subtotal
const MAX_QTY_PER_LINE = 20;
const MAX_LINES = 24;
const ORDER_STATUSES = ['pending', 'confirmed', 'preparing', 'ready', 'out_for_delivery', 'completed', 'cancelled'];
const OPEN_STATUSES = ['pending', 'confirmed', 'preparing', 'ready', 'out_for_delivery'];
const PAYMENTS = ['cash', 'instapay'];
const FULFILMENTS = ['delivery', 'pickup'];

/* --------------------------------- models -------------------------------- */

const I18n = new Schema({ ar: { type: String, trim: true, default: '' }, en: { type: String, trim: true, default: '' } }, { _id: false });

function productSchema() {
  const Size = new Schema({
    key: { type: String, required: true, trim: true, maxlength: 24 },
    label: { type: I18n, default: () => ({}) },
    price: { type: Number, required: true, min: 0 },
    stock: { type: Number, default: null, min: 0 } // null = not tracked
  }, { _id: false });

  const Product = new Schema(
    {
      kind: { type: String, enum: ['drink', 'bean'], required: true, index: true },
      slug: { type: String, required: true, unique: true, trim: true, lowercase: true, maxlength: 80 },
      name: { type: I18n, required: true },
      tagline: { type: I18n, default: () => ({}) },
      description: { type: I18n, default: () => ({}) },
      notes: { ar: { type: [String], default: [] }, en: { type: [String], default: [] } },
      origin: { type: I18n, default: () => ({}) },
      process: { type: I18n, default: () => ({}) },
      roast: { type: String, enum: ['light', 'medium', 'medium-dark', 'dark', null], default: null },
      roastLabel: { type: I18n, default: () => ({}) },
      tags: { type: [String], default: [] }, // fruity | chocolate | nutty | light | medium | dark | milk | black | decaf
      art: {
        style: { type: String, enum: ['cup', 'iced', 'pour', 'bag'], default: 'cup' },
        tone: { type: String, default: '#3b2418' },
        accent: { type: String, default: '#e08a2c' }
      },
      sizes: { type: [Size], validate: [(v) => v && v.length > 0, 'A product needs at least one size'] },
      stock: { type: Number, default: 0, min: 0 }, // bag/bean stock at product level
      active: { type: Boolean, default: true, index: true },
      position: { type: Number, default: 0 }
    },
    { timestamps: true }
  );
  Product.index({ kind: 1, active: 1, position: 1 });
  Product.index({ name: 'text', 'name.ar': 'text', 'name.en': 'text', 'notes.ar': 'text' }, { name: 'product_text' });
  return Product;
}

function orderSchema() {
  const Line = new Schema(
    {
      product: { type: ObjectId, ref: 'Product' },
      slug: { type: String, required: true },
      name: { type: I18n, default: () => ({}) },
      size: { type: String, required: true },
      sizeLabel: { type: I18n, default: () => ({}) },
      qty: { type: Number, required: true, min: 1, max: MAX_QTY_PER_LINE },
      unitPrice: { type: Number, required: true, min: 0 },
      lineTotal: { type: Number, required: true, min: 0 }
    },
    { _id: false }
  );

  const Order = new Schema(
    {
      code: { type: String, required: true, unique: true, trim: true, uppercase: true, maxlength: 16 },
      status: { type: String, enum: ORDER_STATUSES, default: 'pending', index: true },
      customer: {
        name: { type: String, required: true, trim: true, maxlength: 80 },
        phone: { type: String, required: true, trim: true, maxlength: 20 },
        note: { type: String, trim: true, maxlength: 400, default: '' }
      },
      fulfilment: { type: String, enum: FULFILMENTS, default: 'delivery' },
      address: {
        area: { type: String, trim: true, maxlength: 80, default: '' },
        line: { type: String, trim: true, maxlength: 240, default: '' }
      },
      payment: { type: String, enum: PAYMENTS, default: 'cash' },
      items: { type: [Line], validate: [(v) => v && v.length > 0, 'An order needs at least one line'] },
      subtotal: { type: Number, required: true, min: 0 },
      deliveryFee: { type: Number, required: true, min: 0 },
      total: { type: Number, required: true, min: 0 },
      currency: { type: String, default: CURRENCY },
      locale: { type: String, enum: ['ar', 'en'], default: 'ar' },
      timeline: { type: [{ status: String, at: Date }], default: [] },
      meta: {
        ip: { type: String, default: '' },
        userAgent: { type: String, default: '' }
      }
    },
    { timestamps: true }
  );
  Order.index({ createdAt: -1 });
  Order.index({ status: 1, createdAt: -1 });
  Order.index({ 'customer.phone': 1, createdAt: -1 });
  return Order;
}

function recipeSchema() {
  const Recipe = new Schema(
    {
      slug: { type: String, required: true, unique: true, trim: true },
      method: { type: String, enum: ['v60', 'espresso', 'press', 'coldbrew'], required: true, index: true },
      name: { type: I18n, required: true },
      dose: { type: Number, required: true, min: 1 },
      ratio: { type: Number, required: true, min: 1 },
      water: { type: Number, required: true, min: 1 },
      tempC: { type: Number, required: true, min: 0, max: 100 },
      timeSeconds: { type: Number, required: true, min: 1 },
      grind: { type: I18n, default: () => ({}) },
      steps: { ar: { type: [String], default: [] }, en: { type: [String], default: [] } },
      position: { type: Number, default: 0 }
    },
    { timestamps: true }
  );
  return Recipe;
}

function quizSchema() {
  const QuizResponse = new Schema(
    {
      answers: {
        taste: { type: String, default: '' },
        flavour: { type: String, default: '' },
        time: { type: String, default: '' },
        gear: { type: String, default: '' }
      },
      recommendedSlug: { type: String, default: '' },
      recommendedMethod: { type: String, default: '' },
      locale: { type: String, enum: ['ar', 'en'], default: 'ar' }
    },
    { timestamps: true }
  );
  QuizResponse.index({ createdAt: -1 });
  return QuizResponse;
}

function models(conn) {
  return {
    Product: conn.model('Product', productSchema()),
    Order: conn.model('Order', orderSchema()),
    Recipe: conn.model('Recipe', recipeSchema()),
    QuizResponse: conn.model('QuizResponse', quizSchema())
  };
}

/* --------------------------------- helpers ------------------------------- */

function asyncHandler(fn) {
  return function wrapped(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function bad(res, message, code, status) {
  return res.status(status || 422).json({ error: code || 'bad_request', message });
}

function pagination(req, defaultLimit = 20, maxLimit = 100) {
  const limit = Math.min(Math.max(Number(req.query.limit) || defaultLimit, 1), maxLimit);
  const page = Math.max(Number(req.query.page) || 1, 1);
  return { limit, page, skip: (page - 1) * limit };
}

function text(value, max) {
  return String(value == null ? '' : value).trim().slice(0, max);
}

function money(value) {
  return Math.max(0, Math.round(Number(value) || 0));
}

function normalizePhone(raw) {
  let digits = String(raw == null ? '' : raw).replace(/[^\d]/g, '');
  if (digits.startsWith('0020')) digits = digits.slice(4);
  if (digits.length === 12 && digits.startsWith('20')) digits = digits.slice(2);
  if (digits.length === 10 && /^1[0125]/.test(digits)) digits = `0${digits}`;
  return digits;
}

function isEgyptianMobile(digits) {
  return /^01[0125]\d{8}$/.test(digits);
}

function orderCode() {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let out = '';
  const bytes = crypto.randomBytes(5);
  for (let i = 0; i < 5; i += 1) out += alphabet[bytes[i] % alphabet.length];
  return 'BD' + out;
}

// Small in-memory limiter: enough to stop a script hammering order creation.
const hitStore = new Map();
function rateLimit(max, windowMs) {
  return function limiter(req, res, next) {
    const key = `${req.ip || 'unknown'}:${req.baseUrl}${req.path}`;
    const now = Date.now();
    const entry = hitStore.get(key) || { count: 0, reset: now + windowMs };
    if (now > entry.reset) {
      entry.count = 0;
      entry.reset = now + windowMs;
    }
    entry.count += 1;
    hitStore.set(key, entry);
    if (entry.count > max) {
      res.set('Retry-After', String(Math.ceil((entry.reset - now) / 1000)));
      return res.status(429).json({ error: 'rate_limited', message: 'Too many requests, try again shortly' });
    }
    return next();
  };
}
const sweep = setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of hitStore) if (now > entry.reset) hitStore.delete(key);
}, 60000);
if (sweep.unref) sweep.unref();

/* ------------------------------ quiz scoring ----------------------------- */

const QUIZ_WEIGHTS = {
  taste: {
    milk: { chocolate: 2, nutty: 1, milk: 2, dark: 1 },
    black: { fruity: 2, light: 2, black: 2 },
    iced: { chocolate: 1, medium: 2, cold: 2 }
  },
  flavour: {
    fruity: { fruity: 3, light: 1 },
    chocolate: { chocolate: 3, medium: 1 },
    nutty: { nutty: 3, medium: 1 }
  },
  time: {
    morning: { black: 1, medium: 1 },
    afternoon: { milk: 1 },
    night: { decaf: 4 }
  }
};
const METHOD_FOR_GEAR = { filter: 'v60', espresso: 'espresso', press: 'press', none: 'none' };
const DRINK_FOR_TASTE = { milk: 'flat-white', black: 'v60', iced: 'cold-brew' };

function scoreProduct(product, answers) {
  const tags = product.tags || [];
  let score = 0;
  ['taste', 'flavour', 'time'].forEach((question) => {
    const picked = answers[question];
    const weights = QUIZ_WEIGHTS[question] && QUIZ_WEIGHTS[question][picked];
    if (!weights) return;
    Object.keys(weights).forEach((tag) => {
      if (tags.indexOf(tag) !== -1) score += weights[tag];
    });
  });
  return score;
}

/* --------------------------------- routes -------------------------------- */

function routes(models) {
  const { Product, Order, Recipe, QuizResponse } = models;
  const router = express.Router();

  let auth = null;
  try { auth = require('./auth'); } catch (err) { auth = null; }
  const admin = auth
    ? [auth.requireAuth('bodrin', models), auth.requireRole('owner', 'admin')]
    : [(req, res, next) => next(), (req, res) => res.status(501).json({ error: 'auth_missing', message: 'Mount inside the shared service to use admin routes' })];

  function publicProduct(p) {
    const sizes = (p.sizes || []).map((s) => ({ key: s.key, label: s.label, price: s.price, inStock: s.stock == null || s.stock > 0 }));
    const anySize = sizes.some((s) => s.inStock);
    return {
      slug: p.slug,
      kind: p.kind,
      name: p.name,
      tagline: p.tagline,
      description: p.description,
      notes: p.notes,
      origin: p.origin,
      process: p.process,
      roast: p.roast,
      roastLabel: p.roastLabel,
      tags: p.tags,
      art: p.art,
      sizes,
      position: p.position,
      inStock: p.active !== false && anySize && (p.kind !== 'bean' || (p.stock || 0) > 0)
    };
  }

  /* ------------------------------- metadata ------------------------------ */
  router.get('/', (req, res) => {
    res.json({
      app: 'bodrin',
      version: '1.0.0',
      currency: CURRENCY,
      delivery: { fee: DELIVERY_FEE, freeOver: FREE_DELIVERY_OVER },
      endpoints: {
        products: 'GET /products',
        product: 'GET /products/:slug',
        recipes: 'GET /recipes',
        quiz: 'POST /quiz',
        orders: 'POST /orders',
        order: 'GET /orders/:code?phone=01xxxxxxxxx',
        admin: 'GET /admin/orders (JWT owner/admin)'
      }
    });
  });

  /* ------------------------------- products ------------------------------ */
  router.get('/products', asyncHandler(async (req, res) => {
    const { limit, skip } = pagination(req, 60, 100);
    const query = { active: req.query.active === 'false' ? false : true };
    if (req.query.kind && ['drink', 'bean'].includes(req.query.kind)) query.kind = req.query.kind;
    if (req.query.q) {
      const rx = new RegExp(String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [{ 'name.ar': rx }, { 'name.en': rx }, { slug: rx }];
    }
    const [products, count] = await Promise.all([
      Product.find(query).sort({ position: 1, createdAt: 1 }).skip(skip).limit(limit).lean(),
      Product.countDocuments(query)
    ]);
    res.json({ count, products: products.map(publicProduct) });
  }));

  router.get('/products/:slug', asyncHandler(async (req, res) => {
    const product = await Product.findOne({ slug: String(req.params.slug).toLowerCase() }).lean();
    if (!product) return bad(res, 'Product not found', 'not_found', 404);
    res.json({ product: publicProduct(product) });
  }));

  /* -------------------------------- recipes ------------------------------ */
  router.get('/recipes', asyncHandler(async (req, res) => {
    const recipes = await Recipe.find({}).sort({ position: 1 }).lean();
    res.json({ count: recipes.length, recipes });
  }));

  router.get('/recipes/:slug', asyncHandler(async (req, res) => {
    const recipe = await Recipe.findOne({ slug: req.params.slug }).lean();
    if (!recipe) return bad(res, 'Recipe not found', 'not_found', 404);
    res.json({ recipe });
  }));

  /* ---------------------------------- quiz ------------------------------- */
  router.post('/quiz', rateLimit(30, 10 * 60 * 1000), asyncHandler(async (req, res) => {
    const body = req.body || {};
    const answers = {
      taste: text(body.answers && body.answers.taste, 20),
      flavour: text(body.answers && body.answers.flavour, 20),
      time: text(body.answers && body.answers.time, 20),
      gear: text(body.answers && body.answers.gear, 20)
    };
    if (!answers.taste && !answers.flavour) return bad(res, 'Answer at least the taste question');

    const beans = await Product.find({ kind: 'bean', active: true }).lean();
    const scored = beans
      .map((bean) => ({ bean, score: scoreProduct(bean, answers) }))
      .sort((a, b) => b.score - a.score);
    const winner = scored.length ? scored[0].bean : null;

    const method = METHOD_FOR_GEAR[answers.gear] || 'v60';
    const recipe = method === 'none' ? null : await Recipe.findOne({ method }).lean();
    const drinkSlug = DRINK_FOR_TASTE[answers.taste] || 'flat-white';
    const drink = await Product.findOne({ slug: drinkSlug, active: true }).lean();

    const locale = body.locale === 'en' ? 'en' : 'ar';
    await QuizResponse.create({
      answers,
      recommendedSlug: winner ? winner.slug : '',
      recommendedMethod: method,
      locale
    });

    res.json({
      ok: true,
      recommendation: {
        product: winner ? publicProduct(winner) : null,
        recipe: recipe || null,
        drink: drink ? publicProduct(drink) : null,
        method,
        score: scored.length ? scored[0].score : 0
      }
    });
  }));

  /* --------------------------------- orders ------------------------------ */
  router.post('/orders', rateLimit(12, 10 * 60 * 1000), asyncHandler(async (req, res) => {
    const body = req.body || {};
    const customer = body.customer || {};
    const name = text(customer.name, 80);
    const phone = normalizePhone(customer.phone);
    const note = text(customer.note, 400);
    const fulfilment = FULFILMENTS.includes(body.fulfilment) ? body.fulfilment : 'delivery';
    const payment = PAYMENTS.includes(body.payment) ? body.payment : 'cash';
    const area = text(body.address && body.address.area, 80);
    const line = text(body.address && body.address.line, 240);

    if (name.length < 2) return bad(res, 'A name is required', 'invalid_name');
    if (!isEgyptianMobile(phone)) return bad(res, 'An Egyptian mobile number is required', 'invalid_phone');

    const wanted = Array.isArray(body.items) ? body.items.slice(0, MAX_LINES) : [];
    if (!wanted.length) return bad(res, 'The order has no items', 'empty_order');
    if (fulfilment === 'delivery' && (area.length < 2 || line.length < 4)) {
      return bad(res, 'A delivery address is required', 'invalid_address');
    }

    const slugs = [...new Set(wanted.map((i) => text(i && i.slug, 80).toLowerCase()).filter(Boolean))];
    const products = await Product.find({ slug: { $in: slugs }, active: true }).lean();
    const bySlug = new Map(products.map((p) => [p.slug, p]));

    const lines = [];
    for (const item of wanted) {
      const slug = text(item && item.slug, 80).toLowerCase();
      const product = bySlug.get(slug);
      if (!product) return bad(res, `Unknown product: ${slug}`, 'unknown_product');
      const sizeKey = text(item && item.size, 24) || (product.sizes[0] && product.sizes[0].key);
      const size = (product.sizes || []).find((s) => s.key === sizeKey);
      if (!size) return bad(res, `Unknown size for ${slug}`, 'unknown_size');
      const qty = Math.round(Number(item && item.qty));
      if (!Number.isFinite(qty) || qty < 1 || qty > MAX_QTY_PER_LINE) {
        return bad(res, `Quantity for ${slug} must be 1-${MAX_QTY_PER_LINE}`, 'invalid_qty');
      }
      if (size.stock != null && size.stock < qty) {
        return bad(res, `Only ${size.stock} left of ${product.name.ar || slug}`, 'out_of_stock', 409);
      }
      if (product.kind === 'bean' && (product.stock || 0) < qty) {
        return bad(res, `Only ${product.stock || 0} bags left of ${product.name.ar || slug}`, 'out_of_stock', 409);
      }
      const unitPrice = money(size.price);
      lines.push({
        product: product._id,
        slug,
        name: product.name,
        size: size.key,
        sizeLabel: size.label,
        qty,
        unitPrice,
        lineTotal: unitPrice * qty
      });
    }

    const subtotal = lines.reduce((sum, l) => sum + l.lineTotal, 0);
    const deliveryFee = fulfilment === 'pickup' ? 0 : subtotal >= FREE_DELIVERY_OVER ? 0 : DELIVERY_FEE;
    const total = subtotal + deliveryFee;

    let code = orderCode();
    for (let attempt = 0; attempt < 6; attempt += 1) {
      // eslint-disable-next-line no-await-in-loop
      const clash = await Order.exists({ code });
      if (!clash) break;
      code = orderCode();
    }

    const order = await Order.create({
      code,
      status: 'pending',
      customer: { name, phone, note },
      fulfilment,
      address: fulfilment === 'delivery' ? { area, line } : { area: '', line: '' },
      payment,
      items: lines,
      subtotal,
      deliveryFee,
      total,
      currency: CURRENCY,
      locale: body.locale === 'en' ? 'en' : 'ar',
      timeline: [{ status: 'pending', at: new Date() }],
      meta: { ip: req.ip || '', userAgent: text(req.get('user-agent'), 200) }
    });

    // Take the stock after the order exists, so a failed write cannot leak units.
    for (const l of lines) {
      const product = bySlug.get(l.slug);
      const size = (product.sizes || []).find((s) => s.key === l.size);
      // eslint-disable-next-line no-await-in-loop
      const inc = {};
      if (size.stock != null) inc['sizes.$.stock'] = -l.qty;
      if (product.kind === 'bean') inc.stock = -l.qty;
      const result = Object.keys(inc).length
        ? await Product.updateOne(
            { _id: product._id, sizes: { $elemMatch: { key: l.size, ...(size.stock == null ? {} : { stock: { $gte: l.qty } }) } } },
            { $inc: inc }
          )
        : { modifiedCount: 1 };
      if (size.stock != null && result.modifiedCount === 0) {
        await Order.updateOne({ _id: order._id }, { $set: { status: 'cancelled' }, $push: { timeline: { status: 'cancelled', at: new Date() } } });
        return bad(res, 'One of the items just sold out', 'out_of_stock', 409);
      }
    }

    res.status(201).json({
      ok: true,
      order: {
        code: order.code,
        status: order.status,
        subtotal: order.subtotal,
        deliveryFee: order.deliveryFee,
        total: order.total,
        currency: order.currency,
        etaMinutes: fulfilment === 'pickup' ? 20 : 60,
        items: order.items.map((i) => ({ slug: i.slug, size: i.size, qty: i.qty, lineTotal: i.lineTotal }))
      }
    });
  }));

  router.get('/orders/:code', asyncHandler(async (req, res) => {
    const order = await Order.findOne({ code: String(req.params.code).toUpperCase() }).lean();
    if (!order) return bad(res, 'Order not found', 'not_found', 404);
    const phone = normalizePhone(req.query.phone);
    if (!phone || phone !== order.customer.phone) {
      return res.json({ order: { code: order.code, status: order.status, total: order.total, currency: order.currency, createdAt: order.createdAt } });
    }
    res.json({ order });
  }));

  /* --------------------------------- admin ------------------------------- */
  router.get('/admin/orders', admin, asyncHandler(async (req, res) => {
    const { limit, skip } = pagination(req, 30, 100);
    const query = {};
    if (req.query.status) {
      if (!ORDER_STATUSES.includes(req.query.status)) return bad(res, 'Unknown status');
      query.status = req.query.status;
    }
    if (req.query.open === 'true') query.status = { $in: OPEN_STATUSES };
    const [orders, count] = await Promise.all([
      Order.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Order.countDocuments(query)
    ]);
    res.json({ count, orders });
  }));

  router.patch('/admin/orders/:id', admin, asyncHandler(async (req, res) => {
    const status = text(req.body && req.body.status, 24);
    if (!ORDER_STATUSES.includes(status)) return bad(res, 'Unknown status');
    const order = await Order.findByIdAndUpdate(
      req.params.id,
      { $set: { status }, $push: { timeline: { status, at: new Date() } } },
      { new: true }
    ).lean();
    if (!order) return bad(res, 'Order not found', 'not_found', 404);
    res.json({ ok: true, order });
  }));

  router.get('/admin/stats', admin, asyncHandler(async (req, res) => {
    const [byStatus, revenue, top] = await Promise.all([
      Order.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      Order.aggregate([
        { $match: { status: { $ne: 'cancelled' } } },
        { $group: { _id: null, total: { $sum: '$total' }, orders: { $sum: 1 } } }
      ]),
      Order.aggregate([
        { $match: { status: { $ne: 'cancelled' } } },
        { $unwind: '$items' },
        { $group: { _id: '$items.slug', qty: { $sum: '$items.qty' }, revenue: { $sum: '$items.lineTotal' } } },
        { $sort: { qty: -1 } },
        { $limit: 5 }
      ])
    ]);
    res.json({
      byStatus: byStatus.reduce((acc, row) => Object.assign(acc, { [row._id]: row.count }), {}),
      revenue: revenue[0] || { total: 0, orders: 0 },
      topProducts: top
    });
  }));

  router.post('/admin/products', admin, asyncHandler(async (req, res) => {
    const payload = req.body || {};
    if (!payload.slug || !payload.name || !payload.sizes) return bad(res, 'slug, name and sizes are required');
    const product = await Product.create(payload);
    res.status(201).json({ ok: true, product: publicProduct(product.toObject()) });
  }));

  router.patch('/admin/products/:id', admin, asyncHandler(async (req, res) => {
    const product = await Product.findByIdAndUpdate(req.params.id, { $set: req.body || {} }, { new: true, runValidators: true }).lean();
    if (!product) return bad(res, 'Product not found', 'not_found', 404);
    res.json({ ok: true, product: publicProduct(product) });
  }));

  router.delete('/admin/products/:id', admin, asyncHandler(async (req, res) => {
    const product = await Product.findByIdAndUpdate(req.params.id, { $set: { active: false } }, { new: true }).lean();
    if (!product) return bad(res, 'Product not found', 'not_found', 404);
    res.json({ ok: true, archived: product.slug });
  }));

  router.post('/admin/seed', admin, asyncHandler(async (req, res) => {
    const result = await seed(models);
    res.json({ ok: true, ...result });
  }));

  router.use((req, res) => res.status(404).json({ error: 'not_found', path: `/api/bodrin${req.path}` }));

  return router;
}

/* ---------------------------------- seed --------------------------------- */

const DRINK_SEED = [
  ['espresso', 'إسبريسو', 'Espresso', 'قلب المحمصة، 30 مللي', 'The heart of the roastery, 30ml',
    [['single', 'مفرد', 'Single', 45], ['double', 'مزدوج', 'Double', 55]], { style: 'cup', tone: '#3b2418', accent: '#d98324' },
    { ar: ['كاكاو داكن', 'كراميل'], en: ['Dark cocoa', 'Caramel'] }, ['chocolate', 'dark']],
  ['flat-white', 'فلات وايت', 'Flat white', 'إسبريسو مزدوج مع لبن مخملي', 'Double shot, silky milk',
    [['regular', 'وسط', 'Regular', 70]], { style: 'cup', tone: '#4a2f1e', accent: '#f0a44b' },
    { ar: ['بندق', 'حلاوة لبن'], en: ['Hazelnut', 'Milk sweetness'] }, ['nutty', 'milk', 'medium']],
  ['cortado', 'كورتادو', 'Cortado', 'متوازن، قهوة أكتر من لبن', 'Balanced, more coffee than milk',
    [['regular', 'وسط', 'Regular', 60]], { style: 'cup', tone: '#42281a', accent: '#e08a2c' },
    { ar: ['برتقال', 'شوكولاتة'], en: ['Orange', 'Chocolate'] }, ['chocolate', 'medium']],
  ['cappuccino', 'كابوتشينو', 'Cappuccino', 'رغوة كتيفة وقهوة واضحة', 'Thick foam, coffee up front',
    [['regular', 'وسط', 'Regular', 65]], { style: 'cup', tone: '#503322', accent: '#ffc078' },
    { ar: ['كاكاو', 'مكسرات'], en: ['Cocoa', 'Nuts'] }, ['chocolate', 'nutty', 'milk']],
  ['latte', 'لاتيه', 'Latte', 'لبن دافي وحبة متوسطة التحميص', 'Warm milk, medium roast',
    [['regular', 'وسط', 'Regular', 70]], { style: 'cup', tone: '#5a3a26', accent: '#f6d3a3' },
    { ar: ['كراميل', 'فانيلا'], en: ['Caramel', 'Vanilla'] }, ['chocolate', 'milk', 'medium']],
  ['v60', 'V60 مختص', 'V60 pour-over', 'تُحضّر أمامك، حبة واحدة مختارة', 'Brewed to order, single origin',
    [['regular', 'كوب 250 مل', '250ml', 85]], { style: 'pour', tone: '#4b3020', accent: '#e08a2c' },
    { ar: ['ياسمين', 'خوخ'], en: ['Jasmine', 'Peach'] }, ['fruity', 'light', 'black']],
  ['cold-brew', 'كولد برو', 'Cold brew', '16 ساعة نقع على البارد', '16 hours cold steeped',
    [['regular', 'كوب 300 مل', '300ml', 75]], { style: 'iced', tone: '#3a2417', accent: '#e6a866' },
    { ar: ['شوكولاتة حلوة', 'تمر'], en: ['Sweet chocolate', 'Date'] }, ['chocolate', 'medium', 'cold']],
  ['mocha', 'موكا', 'Mocha', 'شوكولاتة داكنة وإسبريسو', 'Dark chocolate and espresso',
    [['regular', 'وسط', 'Regular', 80]], { style: 'cup', tone: '#38200f', accent: '#c9761f' },
    { ar: ['شوكولاتة', 'بندق'], en: ['Chocolate', 'Hazelnut'] }, ['chocolate', 'nutty', 'milk']]
];

const BEAN_SEED = [
  {
    slug: 'ethiopia-yirgacheffe', name: { ar: 'إثيوبيا يرقاتشيف', en: 'Ethiopia Yirgacheffe' },
    tagline: { ar: 'غسيل · 1950–2200 م', en: 'Washed · 1,950–2,200 m' },
    origin: { ar: 'يرقاتشيف، إثيوبيا', en: 'Yirgacheffe, Ethiopia' }, process: { ar: 'غسيل كامل', en: 'Fully washed' },
    roast: 'light', roastLabel: { ar: 'تحميص فاتح', en: 'Light roast' },
    description: { ar: 'حبة فاتحة ومشرقة، حموضة عالية نظيفة وحلاوة زي الشاي. أحسن حاجة لها الفلتر.', en: 'Bright and clean with high acidity and tea-like sweetness. Made for filter.' },
    notes: { ar: ['ياسمين', 'برغموت', 'خوخ'], en: ['Jasmine', 'Bergamot', 'Peach'] },
    tags: ['fruity', 'light', 'black'], art: { style: 'bag', tone: '#8a4b1f', accent: '#f0a44b' },
    stock: 40, sizes: [{ key: '250g', label: { ar: '250 جم', en: '250g' }, price: 250, stock: 24 }, { key: '500g', label: { ar: '500 جم', en: '500g' }, price: 460, stock: 16 }]
  },
  {
    slug: 'colombia-huila', name: { ar: 'كولومبيا هويلا', en: 'Colombia Huila' },
    tagline: { ar: 'عملية عسلية · 1750 م', en: 'Honey process · 1,750 m' },
    origin: { ar: 'هويلا، كولومبيا', en: 'Huila, Colombia' }, process: { ar: 'عملية عسلية', en: 'Honey' },
    roast: 'medium', roastLabel: { ar: 'تحميص متوسط', en: 'Medium roast' },
    description: { ar: 'الحبة اللي تنفع لكل حاجة: حلاوة كراميل وحموضة برتقال خفيفة.', en: 'The all-rounder: caramel sweetness with a light orange acidity.' },
    notes: { ar: ['كراميل', 'بندق', 'برتقال'], en: ['Caramel', 'Hazelnut', 'Orange'] },
    tags: ['chocolate', 'nutty', 'medium', 'milk'], art: { style: 'bag', tone: '#7a4522', accent: '#e6a866' },
    stock: 36, sizes: [{ key: '250g', label: { ar: '250 جم', en: '250g' }, price: 240, stock: 20 }, { key: '500g', label: { ar: '500 جم', en: '500g' }, price: 440, stock: 16 }]
  },
  {
    slug: 'brazil-cerrado', name: { ar: 'البرازيل سيرادو', en: 'Brazil Cerrado' },
    tagline: { ar: 'مجففة طبيعي · 1100 م', en: 'Natural · 1,100 m' },
    origin: { ar: 'سيرادو، البرازيل', en: 'Cerrado, Brazil' }, process: { ar: 'مجففة طبيعي', en: 'Natural' },
    roast: 'medium-dark', roastLabel: { ar: 'تحميص متوسط غامق', en: 'Medium-dark roast' },
    description: { ar: 'ثقيلة وحلوة وقليلة الحموضة. اللي بيحب قهوته مع لبن هيلاقيها بيته.', en: 'Heavy, sweet and low in acidity. The one for milk drinks.' },
    notes: { ar: ['شوكولاتة', 'جوز', 'حلاوة دبس'], en: ['Chocolate', 'Walnut', 'Molasses'] },
    tags: ['chocolate', 'nutty', 'dark', 'milk'], art: { style: 'bag', tone: '#5e3419', accent: '#c9761f' },
    stock: 32, sizes: [{ key: '250g', label: { ar: '250 جم', en: '250g' }, price: 210, stock: 18 }, { key: '500g', label: { ar: '500 جم', en: '500g' }, price: 390, stock: 14 }]
  },
  {
    slug: 'house-blend', name: { ar: 'بيتش بلند بودرين', en: 'BODRIN House blend' },
    tagline: { ar: 'برازيل + كولومبيا · تحميص المحمصة', en: 'Brazil + Colombia, our daily roast' },
    origin: { ar: 'البرازيل وكولومبيا', en: 'Brazil and Colombia' }, process: { ar: 'بلند', en: 'Blend' },
    roast: 'medium-dark', roastLabel: { ar: 'تحميص متوسط غامق', en: 'Medium-dark roast' },
    description: { ar: 'البلند اليومي بتاعنا: ثابت الطعم مهما اختلف الموسم.', en: 'Our everyday blend: consistent cup to cup.' },
    notes: { ar: ['كاكاو', 'مكسرات', 'عسل'], en: ['Cocoa', 'Nuts', 'Honey'] },
    tags: ['chocolate', 'nutty', 'dark', 'milk'], art: { style: 'bag', tone: '#6b3a1c', accent: '#e08a2c' },
    stock: 48, sizes: [{ key: '250g', label: { ar: '250 جم', en: '250g' }, price: 195, stock: 28 }, { key: '500g', label: { ar: '500 جم', en: '500g' }, price: 360, stock: 20 }]
  },
  {
    slug: 'decaf-colombia', name: { ar: 'ديكاف كولومبيا', en: 'Colombia Decaf' },
    tagline: { ar: 'منزوعة الكافيين بقصب السكر', en: 'Sugarcane decaf' },
    origin: { ar: 'كولومبيا', en: 'Colombia' }, process: { ar: 'إزالة كافيين بقصب السكر', en: 'Sugarcane decaffeination' },
    roast: 'medium', roastLabel: { ar: 'تحميص متوسط', en: 'Medium roast' },
    description: { ar: 'من غير كافيين ومن غير ما تخسر الطعم.', en: 'No caffeine, no lost flavour.' },
    notes: { ar: ['شوكولاتة باللبن', 'تفاح'], en: ['Milk chocolate', 'Apple'] },
    tags: ['chocolate', 'medium', 'decaf'], art: { style: 'bag', tone: '#4c3a2a', accent: '#d9c3a3' },
    stock: 18, sizes: [{ key: '250g', label: { ar: '250 جم', en: '250g' }, price: 240, stock: 10 }, { key: '500g', label: { ar: '500 جم', en: '500g' }, price: 440, stock: 8 }]
  }
];

const RECIPE_SEED = [
  {
    slug: 'v60', method: 'v60', name: { ar: 'V60', en: 'V60' }, dose: 15, ratio: 16, water: 240, tempC: 94,
    timeSeconds: 165, grind: { ar: 'متوسط ناعم، زي ملح البحر', en: 'Medium fine, like sea salt' }, position: 1,
    steps: {
      ar: ['بلل الفلتر بمية ساخنة وتخلص منها.', 'حط البن واعمل حفرة صغيرة في النص.', '30 جم مية لـ 30 ثانية (bloom).', 'كمّل المية على 3 مرات لحد 240 جم.', 'الوقت الكلي من 2:30 لـ 3 دقايق.'],
      en: ['Rinse the filter with hot water and discard.', 'Add the grounds, make a small well in the middle.', '30g water for 30 seconds to bloom.', 'Pour the rest in three rounds up to 240g.', 'Total brew time 2:30 to 3:00.']
    }
  },
  {
    slug: 'espresso', method: 'espresso', name: { ar: 'إسبريسو', en: 'Espresso' }, dose: 18, ratio: 2, water: 36,
    tempC: 93, timeSeconds: 27, grind: { ar: 'ناعم جدًا، زي السكر البودرة', en: 'Very fine, like powdered sugar' }, position: 2,
    steps: {
      ar: ['18 جم في السلة، وزّعهم وضغطهم.', 'اشطف رأس الماكينة قبل ما تحط البورتافلتر.', 'استخرج 36 جم في 27 ثانية تقريبًا.', 'لو طلع حامض جدًا نعّم الطحنة، ولو مر خشنها.'],
      en: ['18g in the basket, distribute and tamp.', 'Flush the group head before locking in.', 'Pull 36g in about 27 seconds.', 'Too sour: grind finer. Too bitter: coarser.']
    }
  },
  {
    slug: 'press', method: 'press', name: { ar: 'فرنش بريس', en: 'French press' }, dose: 18, ratio: 15, water: 270,
    tempC: 92, timeSeconds: 240, grind: { ar: 'خشن، زي حبيبات الملح الخشن', en: 'Coarse, like coarse salt' }, position: 3,
    steps: {
      ar: ['حط البن في البرس وصب المية كلها مرة واحدة.', 'استنى 4 دقايق من غير ما تحرك.', 'اكسر الطبقة اللي فوق بالملعقة.', 'اضغط على راحتك وصب على طول.'],
      en: ['Add the grounds, pour all the water at once.', 'Wait four minutes, do not stir.', 'Break the crust with a spoon.', 'Press gently and pour straight away.']
    }
  },
  {
    slug: 'cold-brew', method: 'coldbrew', name: { ar: 'كولد برو', en: 'Cold brew' }, dose: 60, ratio: 8, water: 480,
    tempC: 4, timeSeconds: 57600, grind: { ar: 'خشن جدًا', en: 'Extra coarse' }, position: 4,
    steps: {
      ar: ['60 جم بن خشن على 480 جم مية باردة.', 'غطيه وسيبه في التلاجة 16 ساعة.', 'صفّيه مرتين بمصفاة ورقية.', 'يتقدم على تلج، ويقعد في التلاجة 5 أيام.'],
      en: ['60g coarse grounds to 480g cold water.', 'Cover and refrigerate for 16 hours.', 'Strain twice through a paper filter.', 'Serve over ice, keeps five days refrigerated.']
    }
  }
];

async function seed(models) {
  const { Product, Recipe } = models;
  const products = [];

  DRINK_SEED.forEach((row, index) => {
    const [slug, ar, en, taglineAr, taglineEn, sizes, art, notes, tags] = row;
    products.push({
      kind: 'drink', slug, name: { ar, en }, tagline: { ar: taglineAr, en: taglineEn },
      notes, tags, art, active: true, position: index + 1,
      sizes: sizes.map(([key, labelAr, labelEn, price]) => ({ key, label: { ar: labelAr, en: labelEn }, price, stock: null }))
    });
  });

  BEAN_SEED.forEach((bean, index) => {
    products.push(Object.assign({ kind: 'bean', active: true, position: index + 1 }, bean));
  });

  for (const product of products) {
    // eslint-disable-next-line no-await-in-loop
    await Product.updateOne({ slug: product.slug }, { $set: product }, { upsert: true });
  }
  for (const recipe of RECIPE_SEED) {
    // eslint-disable-next-line no-await-in-loop
    await Recipe.updateOne({ slug: recipe.slug }, { $set: recipe }, { upsert: true });
  }

  return { products: products.length, recipes: RECIPE_SEED.length };
}

/* ------------------------- standalone (local testing) -------------------- */

if (require.main === module) {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('MONGODB_URI is required to run bodrin.js on its own.');
    process.exit(1);
  }
  const conn = mongoose.createConnection(uri, { dbName: process.env.MONGODB_DB || 'bodrin' });
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use('/api/bodrin', routes(models(conn)));
  const port = Number(process.env.PORT || 4001);
  conn.asPromise().then(() => seed(models(conn))).then(() => {
    app.listen(port, () => console.log(`[bodrin] http://localhost:${port}/api/bodrin`));
  }).catch((err) => {
    console.error('[bodrin] failed to start:', err.message);
    process.exit(1);
  });
}

module.exports = { models, routes, seed, constants: { DELIVERY_FEE, FREE_DELIVERY_OVER, CURRENCY, ORDER_STATUSES } };
