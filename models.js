'use strict';

const mongoose = require('mongoose');

const { Schema } = mongoose;

const cache = Object.create(null);

function userSchema() {
  return new Schema(
    {
      email: { type: String, required: true, unique: true, lowercase: true, trim: true },
      name: { type: String, trim: true, default: '' },
      passwordHash: { type: String, required: true, select: false },
      role: { type: String, enum: ['owner', 'admin', 'demo', 'member'], default: 'member' },
      tokenVersion: { type: Number, default: 0 },
      lastLoginAt: { type: Date, default: null },
    },
    { timestamps: true }
  );
}

function wirdModels(conn) {
  const Goal = conn.model(
    'Goal',
    new Schema(
      {
        user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
        dailyPages: { type: Number, default: 1, min: 0 },
        dailyMinutes: { type: Number, default: 10, min: 0 },
        reminderTime: { type: String, default: '06:00' },
        timezone: { type: String, default: 'Africa/Cairo' },
      },
      { timestamps: true }
    )
  );

  const Log = conn.model(
    'Log',
    new Schema(
      {
        user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
        date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
        pages: { type: Number, default: 0, min: 0 },
        minutes: { type: Number, default: 0, min: 0 },
        surah: { type: String, default: '', trim: true },
        fromAyah: { type: Number, default: null },
        toAyah: { type: Number, default: null },
        completed: { type: Boolean, default: false },
        note: { type: String, default: '', trim: true },
      },
      { timestamps: true }
    )
  );
  Log.schema.index({ user: 1, date: -1 });

  return { Goal, Log };
}

function devvaultModels(conn) {
  const Snippet = conn.model(
    'Snippet',
    new Schema(
      {
        user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
        title: { type: String, required: true, trim: true, maxlength: 160 },
        description: { type: String, default: '', trim: true, maxlength: 500 },
        language: { type: String, default: 'plaintext', trim: true, lowercase: true },
        code: { type: String, required: true, maxlength: 200000 },
        tags: { type: [String], default: [] },
        favorite: { type: Boolean, default: false },
      },
      { timestamps: true }
    )
  );
  Snippet.schema.index({ user: 1, createdAt: -1 });
  Snippet.schema.index({ user: 1, tags: 1 });
  Snippet.schema.index(
    { title: 'text', description: 'text', tags: 'text' },
    { name: 'snippet_text' }
  );

  return { Snippet };
}

function dukkanModels(conn) {
  const Product = conn.model(
    'Product',
    new Schema(
      {
        name: { type: String, required: true, trim: true },
        slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
        description: { type: String, default: '', trim: true },
        price: { type: Number, required: true, min: 0 },
        currency: { type: String, default: 'EGP' },
        stock: { type: Number, default: 0, min: 0 },
        category: { type: String, default: 'general', index: true, trim: true, lowercase: true },
        images: { type: [String], default: [] },
        active: { type: Boolean, default: true },
      },
      { timestamps: true }
    )
  );

  const Cart = conn.model(
    'Cart',
    new Schema(
      {
        user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
        items: [
          {
            product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
            qty: { type: Number, default: 1, min: 1 },
          },
        ],
      },
      { timestamps: true }
    )
  );

  const Order = conn.model(
    'Order',
    new Schema(
      {
        reference: { type: String, required: true, unique: true },
        user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
        items: [
          {
            product: { type: Schema.Types.ObjectId, ref: 'Product' },
            name: { type: String, required: true },
            price: { type: Number, required: true, min: 0 },
            qty: { type: Number, required: true, min: 1 },
          },
        ],
        subtotal: { type: Number, required: true, min: 0 },
        shipping: { type: Number, default: 0, min: 0 },
        total: { type: Number, required: true, min: 0 },
        currency: { type: String, default: 'EGP' },
        status: {
          type: String,
          enum: ['pending', 'paid', 'shipped', 'delivered', 'cancelled'],
          default: 'pending',
          index: true,
        },
        customer: {
          name: { type: String, default: '' },
          phone: { type: String, default: '' },
          address: { type: String, default: '' },
          city: { type: String, default: '' },
          notes: { type: String, default: '' },
        },
      },
      { timestamps: true }
    )
  );

  return { Product, Cart, Order };
}

function masrModels(conn) {
  const Article = conn.model(
    'Article',
    new Schema(
      {
        title: { type: String, required: true, trim: true },
        slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
        summary: { type: String, default: '', trim: true },
        body: { type: String, required: true },
        category: { type: String, default: 'عام', index: true, trim: true },
        tags: { type: [String], default: [] },
        source: { type: String, default: 'مصر اليوم', trim: true },
        imageUrl: { type: String, default: '' },
        author: { type: String, default: 'غرفة تحرير مصر اليوم', trim: true },
        publishedAt: { type: Date, default: Date.now, index: true },
        featured: { type: Boolean, default: false },
        views: { type: Number, default: 0, min: 0 },
      },
      { timestamps: true }
    )
  );
  Article.schema.index({ publishedAt: -1, category: 1 });
  Article.schema.index({ title: 'text', summary: 'text', body: 'text', tags: 'text' }, { name: 'article_text' });

  const Bookmark = conn.model(
    'Bookmark',
    new Schema(
      {
        user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
        article: { type: Schema.Types.ObjectId, ref: 'Article', required: true },
      },
      { timestamps: true }
    )
  );
  Bookmark.schema.index({ user: 1, article: 1 }, { unique: true });

  return { Article, Bookmark };
}

const BUILDERS = {
  wird: wirdModels,
  devvault: devvaultModels,
  dukkan: dukkanModels,
  masr: masrModels,
};

function modelsFor(app, conn) {
  if (!BUILDERS[app]) throw new Error(`Unknown app namespace: ${app}`);
  if (cache[app] && cache[app].conn === conn) return cache[app].models;
  const models = { User: conn.model('User', userSchema()), ...BUILDERS[app](conn) };
  cache[app] = { conn, models };
  return models;
}

module.exports = modelsFor;
