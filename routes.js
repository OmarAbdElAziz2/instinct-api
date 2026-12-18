'use strict';

const express = require('express');
const { connection } = require('./db');
const modelsFor = require('./models');
const { authRouter, requireAuth, requireRole, publicUser } = require('./auth');

function asyncHandler(fn) {
  return function wrapped(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function badRequest(res, message, code = 'bad_request') {
  return res.status(422).json({ error: code, message });
}

function pagination(req, defaultLimit = 20, maxLimit = 100) {
  const limit = Math.min(Math.max(Number(req.query.limit) || defaultLimit, 1), maxLimit);
  const page = Math.max(Number(req.query.page) || 1, 1);
  return { limit, page, skip: (page - 1) * limit };
}

function slugify(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

/* ------------------------------- WIRD ------------------------------- */

function wirdRoutes(models) {
  const router = express.Router();
  const { Goal, Log } = models;

  router.get('/goal', requireAuth('wird', models), asyncHandler(async (req, res) => {
    const goal = (await Goal.findOne({ user: req.user._id })) || {
      dailyPages: 1,
      dailyMinutes: 10,
      reminderTime: '06:00',
      timezone: 'Africa/Cairo',
    };
    res.json({ goal });
  }));

  router.put('/goal', requireAuth('wird', models), asyncHandler(async (req, res) => {
    const patch = {};
    for (const key of ['dailyPages', 'dailyMinutes', 'reminderTime', 'timezone']) {
      if (req.body && req.body[key] !== undefined) patch[key] = req.body[key];
    }
    const goal = await Goal.findOneAndUpdate(
      { user: req.user._id },
      { $set: patch },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
    res.json({ goal });
  }));

  router.get('/logs', requireAuth('wird', models), asyncHandler(async (req, res) => {
    const { limit, skip } = pagination(req, 30, 200);
    const filter = { user: req.user._id };
    if (req.query.from || req.query.to) {
      filter.date = {};
      if (req.query.from) filter.date.$gte = String(req.query.from);
      if (req.query.to) filter.date.$lte = String(req.query.to);
    }
    const [logs, total] = await Promise.all([
      Log.find(filter).sort({ date: -1 }).skip(skip).limit(limit),
      Log.countDocuments(filter),
    ]);
    res.json({ logs, total });
  }));

  router.post('/logs', requireAuth('wird', models), asyncHandler(async (req, res) => {
    const body = req.body || {};
    const date = String(body.date || today());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return badRequest(res, 'date must be YYYY-MM-DD');
    const log = await Log.findOneAndUpdate(
      { user: req.user._id, date },
      {
        $set: {
          pages: Number(body.pages) || 0,
          minutes: Number(body.minutes) || 0,
          surah: body.surah || '',
          fromAyah: body.fromAyah ?? null,
          toAyah: body.toAyah ?? null,
          completed: Boolean(body.completed),
          note: body.note || '',
        },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
    res.status(201).json({ log });
  }));

  router.patch('/logs/:id', requireAuth('wird', models), asyncHandler(async (req, res) => {
    const log = await Log.findOneAndUpdate(
      { _id: req.params.id, user: req.user._id },
      { $set: req.body || {} },
      { new: true, runValidators: true }
    );
    if (!log) return res.status(404).json({ error: 'not_found', message: 'Log not found' });
    res.json({ log });
  }));

  router.delete('/logs/:id', requireAuth('wird', models), asyncHandler(async (req, res) => {
    const result = await Log.deleteOne({ _id: req.params.id, user: req.user._id });
    if (!result.deletedCount) return res.status(404).json({ error: 'not_found', message: 'Log not found' });
    res.json({ ok: true });
  }));

  router.get('/stats', requireAuth('wird', models), asyncHandler(async (req, res) => {
    const logs = await Log.find({ user: req.user._id }).sort({ date: -1 }).limit(400).lean();
    const completed = logs.filter((l) => l.completed);
    const dates = new Set(completed.map((l) => l.date));
    let streak = 0;
    const cursor = new Date();
    for (;;) {
      const key = cursor.toISOString().slice(0, 10);
      if (!dates.has(key)) break;
      streak += 1;
      cursor.setUTCDate(cursor.getUTCDate() - 1);
    }
    res.json({
      totalDays: logs.length,
      completedDays: completed.length,
      currentStreak: streak,
      totalPages: logs.reduce((sum, l) => sum + (l.pages || 0), 0),
      totalMinutes: logs.reduce((sum, l) => sum + (l.minutes || 0), 0),
      last7Days: logs.filter((l) => l.date >= new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10)),
    });
  }));

  return router;
}

/* ----------------------------- DEVAULT ------------------------------ */

function devvaultRoutes(models) {
  const router = express.Router();
  const { Snippet } = models;
  const auth = requireAuth('devvault', models);

  router.get('/snippets', auth, asyncHandler(async (req, res) => {
    const { limit, skip } = pagination(req, 20, 100);
    const filter = { user: req.user._id };
    if (req.query.language) filter.language = String(req.query.language).toLowerCase();
    if (req.query.tag) filter.tags = String(req.query.tag).toLowerCase();
    if (req.query.favorite === 'true') filter.favorite = true;
    if (req.query.q) filter.$text = { $search: String(req.query.q) };
    const [snippets, total] = await Promise.all([
      Snippet.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      Snippet.countDocuments(filter),
    ]);
    res.json({ snippets, total });
  }));

  router.post('/snippets', auth, asyncHandler(async (req, res) => {
    const body = req.body || {};
    if (!body.title || !body.code) return badRequest(res, 'title and code are required');
    const snippet = await Snippet.create({
      user: req.user._id,
      title: body.title,
      description: body.description || '',
      language: (body.language || 'plaintext').toLowerCase(),
      code: body.code,
      tags: Array.isArray(body.tags) ? body.tags.map((t) => String(t).toLowerCase()) : [],
      favorite: Boolean(body.favorite),
    });
    res.status(201).json({ snippet });
  }));

  router.get('/snippets/:id', auth, asyncHandler(async (req, res) => {
    const snippet = await Snippet.findOne({ _id: req.params.id, user: req.user._id });
    if (!snippet) return res.status(404).json({ error: 'not_found', message: 'Snippet not found' });
    res.json({ snippet });
  }));

  router.patch('/snippets/:id', auth, asyncHandler(async (req, res) => {
    const snippet = await Snippet.findOneAndUpdate(
      { _id: req.params.id, user: req.user._id },
      { $set: req.body || {} },
      { new: true, runValidators: true }
    );
    if (!snippet) return res.status(404).json({ error: 'not_found', message: 'Snippet not found' });
    res.json({ snippet });
  }));

  router.delete('/snippets/:id', auth, asyncHandler(async (req, res) => {
    const result = await Snippet.deleteOne({ _id: req.params.id, user: req.user._id });
    if (!result.deletedCount) return res.status(404).json({ error: 'not_found', message: 'Snippet not found' });
    res.json({ ok: true });
  }));

  router.get('/tags', auth, asyncHandler(async (req, res) => {
    const rows = await Snippet.aggregate([
      { $match: { user: req.user._id } },
      { $unwind: '$tags' },
      { $group: { _id: '$tags', count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
      { $limit: 100 },
    ]);
    res.json({ tags: rows.map((r) => ({ tag: r._id, count: r.count })) });
  }));

  router.get('/stats', auth, asyncHandler(async (req, res) => {
    const [total, languages, favorites] = await Promise.all([
      Snippet.countDocuments({ user: req.user._id }),
      Snippet.aggregate([
        { $match: { user: req.user._id } },
        { $group: { _id: '$language', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      Snippet.countDocuments({ user: req.user._id, favorite: true }),
    ]);
    res.json({ total, favorites, languages: languages.map((l) => ({ language: l._id, count: l.count })) });
  }));

  return router;
}

/* ------------------------------- DUKKAN ----------------------------- */

function dukkanRoutes(models) {
  const router = express.Router();
  const { Product, Cart, Order } = models;
  const auth = requireAuth('dukkan', models);
  const admin = [auth, requireRole('admin', 'owner')];

  router.get('/products', asyncHandler(async (req, res) => {
    const { limit, skip } = pagination(req, 24, 100);
    const filter = { active: true };
    if (req.query.category) filter.category = String(req.query.category).toLowerCase();
    if (req.query.q) filter.name = new RegExp(String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const [products, total] = await Promise.all([
      Product.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      Product.countDocuments(filter),
    ]);
    res.json({ products, total, page: Number(req.query.page) || 1, limit });
  }));

  router.get('/products/:slug', asyncHandler(async (req, res) => {
    const product = await Product.findOne({ slug: req.params.slug });
    if (!product) return res.status(404).json({ error: 'not_found', message: 'Product not found' });
    res.json({ product });
  }));

  router.post('/products', ...admin, asyncHandler(async (req, res) => {
    const body = req.body || {};
    if (!body.name || body.price === undefined) return badRequest(res, 'name and price are required');
    const slug = body.slug ? slugify(body.slug) : slugify(body.name);
    const product = await Product.create({
      name: body.name,
      slug,
      description: body.description || '',
      price: Number(body.price),
      currency: body.currency || 'EGP',
      stock: Number(body.stock) || 0,
      category: (body.category || 'general').toLowerCase(),
      images: Array.isArray(body.images) ? body.images : [],
      active: body.active === undefined ? true : Boolean(body.active),
    });
    res.status(201).json({ product });
  }));

  router.patch('/products/:id', ...admin, asyncHandler(async (req, res) => {
    const patch = { ...(req.body || {}) };
    if (patch.name && !patch.slug) patch.slug = slugify(patch.name);
    const product = await Product.findByIdAndUpdate(req.params.id, { $set: patch }, { new: true, runValidators: true });
    if (!product) return res.status(404).json({ error: 'not_found', message: 'Product not found' });
    res.json({ product });
  }));

  router.delete('/products/:id', ...admin, asyncHandler(async (req, res) => {
    const product = await Product.findByIdAndUpdate(req.params.id, { $set: { active: false } }, { new: true });
    if (!product) return res.status(404).json({ error: 'not_found', message: 'Product not found' });
    res.json({ product, archived: true });
  }));

  async function cartFor(userId) {
    let cart = await Cart.findOne({ user: userId }).populate('items.product');
    if (!cart) cart = await Cart.create({ user: userId, items: [] });
    return cart;
  }

  router.get('/cart', auth, asyncHandler(async (req, res) => {
    const cart = await cartFor(req.user._id);
    const items = cart.items
      .filter((item) => item.product)
      .map((item) => ({
        productId: item.product._id,
        name: item.product.name,
        slug: item.product.slug,
        price: item.product.price,
        qty: item.qty,
        lineTotal: item.product.price * item.qty,
      }));
    res.json({
      cart: {
        items,
        subtotal: items.reduce((sum, i) => sum + i.lineTotal, 0),
        currency: items.length ? 'EGP' : 'EGP',
      },
    });
  }));

  router.post('/cart/items', auth, asyncHandler(async (req, res) => {
    const productId = req.body && req.body.productId;
    const qty = Math.max(Number((req.body && req.body.qty) || 1), 1);
    const product = await Product.findById(productId);
    if (!product || !product.active) return res.status(404).json({ error: 'not_found', message: 'Product not found' });
    const cart = await cartFor(req.user._id);
    const existing = cart.items.find((item) => String(item.product) === String(product._id));
    if (existing) existing.qty += qty;
    else cart.items.push({ product: product._id, qty });
    await cart.save();
    await cart.populate('items.product');
    res.status(201).json({ cart });
  }));

  router.patch('/cart/items/:productId', auth, asyncHandler(async (req, res) => {
    const qty = Number((req.body && req.body.qty) || 0);
    const cart = await cartFor(req.user._id);
    const item = cart.items.find((entry) => String(entry.product) === String(req.params.productId));
    if (!item) return res.status(404).json({ error: 'not_found', message: 'Item not in cart' });
    if (qty <= 0) cart.items = cart.items.filter((entry) => String(entry.product) !== String(req.params.productId));
    else item.qty = qty;
    await cart.save();
    res.json({ cart });
  }));

  router.delete('/cart/items/:productId', auth, asyncHandler(async (req, res) => {
    const cart = await cartFor(req.user._id);
    cart.items = cart.items.filter((entry) => String(entry.product) !== String(req.params.productId));
    await cart.save();
    res.json({ cart });
  }));

  router.post('/orders', auth, asyncHandler(async (req, res) => {
    const cart = await Cart.findOne({ user: req.user._id }).populate('items.product');
    if (!cart || !cart.items.length) return badRequest(res, 'Cart is empty', 'empty_cart');
    const items = cart.items
      .filter((item) => item.product)
      .map((item) => ({
        product: item.product._id,
        name: item.product.name,
        price: item.product.price,
        qty: item.qty,
      }));
    if (!items.length) return badRequest(res, 'Cart is empty', 'empty_cart');
    const subtotal = items.reduce((sum, item) => sum + item.price * item.qty, 0);
    const shipping = subtotal >= 500 ? 0 : 50;
    const order = await Order.create({
      reference: `DK-${Date.now().toString(36).toUpperCase()}`,
      user: req.user._id,
      items,
      subtotal,
      shipping,
      total: subtotal + shipping,
      currency: 'EGP',
      status: 'pending',
      customer: (req.body && req.body.customer) || {},
    });
    await Promise.all(
      items.map((item) => Product.updateOne({ _id: item.product }, { $inc: { stock: -item.qty } }))
    );
    cart.items = [];
    await cart.save();
    res.status(201).json({ order });
  }));

  router.get('/orders', auth, asyncHandler(async (req, res) => {
    const { limit, skip } = pagination(req, 20, 100);
    const filter = req.user.role === 'admin' || req.user.role === 'owner' ? {} : { user: req.user._id };
    if (req.query.status) filter.status = String(req.query.status);
    const [orders, total] = await Promise.all([
      Order.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      Order.countDocuments(filter),
    ]);
    res.json({ orders, total });
  }));

  router.get('/orders/:id', auth, asyncHandler(async (req, res) => {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ error: 'not_found', message: 'Order not found' });
    const owns = String(order.user) === String(req.user._id);
    if (!owns && !['admin', 'owner'].includes(req.user.role)) {
      return res.status(403).json({ error: 'forbidden', message: 'Not your order' });
    }
    res.json({ order });
  }));

  router.patch('/orders/:id', ...admin, asyncHandler(async (req, res) => {
    const status = req.body && req.body.status;
    const allowed = ['pending', 'paid', 'shipped', 'delivered', 'cancelled'];
    if (!allowed.includes(status)) return badRequest(res, `status must be one of ${allowed.join(', ')}`);
    const order = await Order.findByIdAndUpdate(req.params.id, { $set: { status } }, { new: true });
    if (!order) return res.status(404).json({ error: 'not_found', message: 'Order not found' });
    res.json({ order });
  }));

  return router;
}

/* -------------------------------- MASR ------------------------------ */

function masrRoutes(models) {
  const router = express.Router();
  const { Article, Bookmark } = models;
  const auth = requireAuth('masr', models);
  const admin = [auth, requireRole('admin', 'owner')];

  router.get('/articles', asyncHandler(async (req, res) => {
    const { limit, skip } = pagination(req, 12, 50);
    const filter = {};
    if (req.query.category) filter.category = String(req.query.category);
    if (req.query.featured === 'true') filter.featured = true;
    if (req.query.q) filter.$text = { $search: String(req.query.q) };
    const [articles, total] = await Promise.all([
      Article.find(filter).select('-body').sort({ publishedAt: -1 }).skip(skip).limit(limit),
      Article.countDocuments(filter),
    ]);
    res.json({ articles, total, page: Number(req.query.page) || 1, limit });
  }));

  router.get('/articles/:slug', asyncHandler(async (req, res) => {
    const article = await Article.findOneAndUpdate(
      { slug: req.params.slug },
      { $inc: { views: 1 } },
      { new: true }
    );
    if (!article) return res.status(404).json({ error: 'not_found', message: 'Article not found' });
    res.json({ article });
  }));

  router.post('/articles', ...admin, asyncHandler(async (req, res) => {
    const body = req.body || {};
    if (!body.title || !body.body) return badRequest(res, 'title and body are required');
    const article = await Article.create({
      title: body.title,
      slug: body.slug ? slugify(body.slug) : slugify(body.title) || `article-${Date.now()}`,
      summary: body.summary || '',
      body: body.body,
      category: body.category || 'عام',
      tags: Array.isArray(body.tags) ? body.tags : [],
      source: body.source || 'مصر اليوم',
      imageUrl: body.imageUrl || '',
      author: body.author || 'غرفة تحرير مصر اليوم',
      publishedAt: body.publishedAt ? new Date(body.publishedAt) : new Date(),
      featured: Boolean(body.featured),
    });
    res.status(201).json({ article });
  }));

  router.patch('/articles/:id', ...admin, asyncHandler(async (req, res) => {
    const article = await Article.findByIdAndUpdate(req.params.id, { $set: req.body || {} }, { new: true, runValidators: true });
    if (!article) return res.status(404).json({ error: 'not_found', message: 'Article not found' });
    res.json({ article });
  }));

  router.delete('/articles/:id', ...admin, asyncHandler(async (req, res) => {
    const result = await Article.deleteOne({ _id: req.params.id });
    if (!result.deletedCount) return res.status(404).json({ error: 'not_found', message: 'Article not found' });
    res.json({ ok: true });
  }));

  router.get('/categories', asyncHandler(async (req, res) => {
    const rows = await Article.aggregate([
      { $group: { _id: '$category', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]);
    res.json({ categories: rows.map((r) => ({ category: r._id, count: r.count })) });
  }));

  router.get('/bookmarks', auth, asyncHandler(async (req, res) => {
    const bookmarks = await Bookmark.find({ user: req.user._id }).populate('article').sort({ createdAt: -1 });
    res.json({ bookmarks });
  }));

  router.post('/bookmarks/:articleId', auth, asyncHandler(async (req, res) => {
    const article = await Article.findById(req.params.articleId);
    if (!article) return res.status(404).json({ error: 'not_found', message: 'Article not found' });
    const bookmark = await Bookmark.findOneAndUpdate(
      { user: req.user._id, article: article._id },
      { $setOnInsert: { user: req.user._id, article: article._id } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
    res.status(201).json({ bookmark });
  }));

  router.delete('/bookmarks/:articleId', auth, asyncHandler(async (req, res) => {
    await Bookmark.deleteOne({ user: req.user._id, article: req.params.articleId });
    res.json({ ok: true });
  }));

  return router;
}

const BUILDERS = {
  wird: wirdRoutes,
  devvault: devvaultRoutes,
  dukkan: dukkanRoutes,
  masr: masrRoutes,
};

function buildRouter(app) {
  if (!BUILDERS[app]) throw new Error(`Unknown app namespace: ${app}`);
  const models = modelsFor(app, connection(app));
  const router = express.Router();
  router.get('/', (req, res) => {
    res.json({ app, auth: `/api/${app}/auth`, authenticated: Boolean(req.headers.authorization) });
  });
  router.use('/auth', authRouter(app, models));
  router.use('/', BUILDERS[app](models));
  router.use((req, res) => res.status(404).json({ error: 'not_found', path: `/api/${app}${req.path}` }));
  return router;
}

module.exports = buildRouter;
module.exports.publicUser = publicUser;
