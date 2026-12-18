"use strict";
/* كوزينة — every API route, exported as a plain Router.
   Mounted by the shared Node service at /api/kouzina. It reads process.env at
   request time and never starts a server of its own. */

const express = require("express");
const crypto = require("crypto");
const mongoose = require("mongoose");
const {
  Course, Instructor, Enrollment, Review, Testimonial, Partner, Message, Subscriber, SiteSetting
} = require("./models");

const router = express.Router();

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const LEVELS = ["beginner", "intermediate", "advanced"];
const STATUSES = ["pending", "confirmed", "cancelled"];

/* ---------------------------------------------------------------- helpers */
function asyncRoute(handler) {
  return function (req, res, next) {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

function text(value, max) {
  if (value == null) return "";
  return String(value).replace(/\s+/g, " ").trim().slice(0, max || 300);
}

function ready() {
  return mongoose.connection.readyState === 1;
}

function requireDb(req, res, next) {
  if (!ready()) return res.status(503).json({ error: "db_unavailable" });
  return next();
}

/* Small in-memory throttle so one client cannot flood the write endpoints. */
const hits = new Map();
function throttle(limit, windowMs) {
  return function (req, res, next) {
    const key = (req.ip || "unknown") + ":" + req.path;
    const now = Date.now();
    const entry = hits.get(key) || { count: 0, reset: now + windowMs };
    if (now > entry.reset) { entry.count = 0; entry.reset = now + windowMs; }
    entry.count += 1;
    hits.set(key, entry);
    if (entry.count > limit) {
      res.set("Retry-After", String(Math.ceil((entry.reset - now) / 1000)));
      return res.status(429).json({ error: "too_many_requests" });
    }
    return next();
  };
}
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of hits) if (now > entry.reset) hits.delete(key);
}, 60000).unref();

function reference() {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i += 1) out += alphabet[crypto.randomInt(alphabet.length)];
  return "KZ-" + out;
}

function shape(doc) {
  if (!doc) return null;
  const plain = typeof doc.toObject === "function" ? doc.toObject() : doc;
  delete plain._id;
  delete plain.__v;
  delete plain.createdAt;
  delete plain.updatedAt;
  return plain;
}

function courseView(course, instructor) {
  const out = shape(course);
  if (instructor) out.teacher = shape(instructor);
  return out;
}

/* ------------------------------------------------------------------ meta */
router.get("/", (req, res) => {
  res.json({
    service: "kouzina",
    version: 1,
    endpoints: [
      "GET /health", "GET /site", "GET /stats", "GET /categories",
      "GET /courses", "GET /courses/:slug", "GET /instructors", "GET /instructors/:slug",
      "GET /testimonials", "GET /partners",
      "POST /enrollments", "GET /enrollments/:reference",
      "POST /messages", "POST /subscribers",
      "GET /admin/enrollments", "PATCH /admin/enrollments/:reference"
    ]
  });
});

router.get("/health", (req, res) => {
  res.json({
    ok: ready(),
    db: mongoose.connection.name || null,
    service: "kouzina",
    time: new Date().toISOString()
  });
});

router.get("/site", requireDb, asyncRoute(async (req, res) => {
  const site = await SiteSetting.findOne({ key: "site" }).lean();
  if (!site) return res.status(404).json({ error: "not_seeded" });
  res.json({ stats: site.stats, categories: site.categories });
}));

router.get("/stats", requireDb, asyncRoute(async (req, res) => {
  const site = await SiteSetting.findOne({ key: "site" }).lean();
  res.json({ stats: site ? site.stats : [] });
}));

router.get("/categories", requireDb, asyncRoute(async (req, res) => {
  const site = await SiteSetting.findOne({ key: "site" }).lean();
  const used = await Course.distinct("category", { published: true });
  const all = site && site.categories.length ? site.categories : [];
  res.json({ categories: all.filter((c) => used.indexOf(c.slug) !== -1) });
}));

/* --------------------------------------------------------------- content */
router.get("/courses", requireDb, asyncRoute(async (req, res) => {
  const filter = { published: true };
  const category = text(req.query.category, 40);
  const level = text(req.query.level, 20);
  const q = text(req.query.q, 80);
  if (category && category !== "all") filter.category = category;
  if (level && LEVELS.indexOf(level) !== -1) filter.level = level;
  if (q) {
    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [{ "title.ar": rx }, { "title.en": rx }, { "summary.ar": rx }, { "summary.en": rx }];
  }

  const sort = text(req.query.sort, 20) || "popular";
  const order = sort === "priceAsc" ? { price: 1 }
    : sort === "priceDesc" ? { price: -1 }
      : sort === "rating" ? { rating: -1 }
        : { reviews: -1, order: 1 };

  const courses = await Course.find(filter).sort(order).lean();
  const teachers = await Instructor.find().lean();
  const bySlug = new Map(teachers.map((t) => [t.slug, shape(t)]));
  res.json({
    count: courses.length,
    courses: courses.map((c) => courseView(c, bySlug.get(c.teacherSlug)))
  });
}));

router.get("/courses/:slug", requireDb, asyncRoute(async (req, res) => {
  const course = await Course.findOne({ slug: req.params.slug, published: true }).lean();
  if (!course) return res.status(404).json({ error: "course_not_found" });
  const instructor = await Instructor.findOne({ slug: course.teacherSlug }).lean();
  const reviews = await Review.find({ courseSlug: course.slug, approved: true })
    .sort({ createdAt: -1 }).limit(20).lean();
  res.json({
    course: courseView(course, instructor),
    reviews: reviews.map((r) => ({ name: r.name, rating: r.rating, body: r.body, at: r.createdAt }))
  });
}));

router.get("/instructors", requireDb, asyncRoute(async (req, res) => {
  const items = await Instructor.find().sort({ order: 1, slug: 1 }).lean();
  res.json({ count: items.length, instructors: items.map(shape) });
}));

router.get("/instructors/:slug", requireDb, asyncRoute(async (req, res) => {
  const teacher = await Instructor.findOne({ slug: req.params.slug }).lean();
  if (!teacher) return res.status(404).json({ error: "instructor_not_found" });
  const courses = await Course.find({ teacherSlug: teacher.slug, published: true }).sort({ order: 1 }).lean();
  res.json({ instructor: shape(teacher), courses: courses.map((c) => courseView(c)) });
}));

router.get("/testimonials", requireDb, asyncRoute(async (req, res) => {
  const items = await Testimonial.find().sort({ order: 1 }).lean();
  res.json({ testimonials: items.map(shape) });
}));

router.get("/partners", requireDb, asyncRoute(async (req, res) => {
  const items = await Partner.find().sort({ order: 1 }).lean();
  res.json({ partners: items.map(shape) });
}));

/* ------------------------------------------------------------- enrolment */
router.post("/enrollments", throttle(12, 60 * 60 * 1000), requireDb, asyncRoute(async (req, res) => {
  const body = req.body || {};
  const name = text(body.name, 120);
  const email = text(body.email, 160).toLowerCase();
  const phone = text(body.phone, 24);
  const coupon = text(body.coupon, 40);
  const slug = text(body.courseSlug, 80);
  const locale = body.locale === "en" ? "en" : "ar";

  const errors = {};
  if (name.length < 2) errors.name = "invalid_name";
  if (!EMAIL.test(email)) errors.email = "invalid_email";
  const digits = phone.replace(/\D/g, "");
  if (phone && (digits.length < 8 || digits.length > 15)) errors.phone = "invalid_phone";
  if (!slug) errors.courseSlug = "missing_course";
  if (Object.keys(errors).length) return res.status(400).json({ error: "validation_failed", fields: errors });

  const course = await Course.findOne({ slug, published: true }).lean();
  if (!course) return res.status(404).json({ error: "course_not_found" });

  const existing = await Enrollment.findOne({ courseSlug: slug, email }).lean();
  if (existing) {
    return res.status(200).json({ ok: true, duplicate: true, enrollment: shape(existing) });
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const doc = await Enrollment.create({
        reference: reference(),
        courseSlug: course.slug,
        courseTitle: course.title && course.title.ar ? course.title.ar : "",
        name, email, phone, coupon, locale,
        price: course.price,
        status: "pending"
      });
      return res.status(201).json({ ok: true, enrollment: shape(doc) });
    } catch (error) {
      const duplicate = error && error.code === 11000;
      if (!duplicate) throw error;
      const again = await Enrollment.findOne({ courseSlug: slug, email }).lean();
      if (again) return res.status(200).json({ ok: true, duplicate: true, enrollment: shape(again) });
    }
  }
  return res.status(500).json({ error: "reference_conflict" });
}));

router.get("/enrollments/:reference", requireDb, asyncRoute(async (req, res) => {
  const email = text(req.query.email, 160).toLowerCase();
  if (!EMAIL.test(email)) return res.status(400).json({ error: "email_required" });
  const doc = await Enrollment.findOne({ reference: text(req.params.reference, 20), email }).lean();
  if (!doc) return res.status(404).json({ error: "not_found" });
  res.json({ enrollment: shape(doc) });
}));

/* --------------------------------------------------- messages, newsletter */
router.post("/messages", throttle(10, 60 * 60 * 1000), requireDb, asyncRoute(async (req, res) => {
  const body = req.body || {};
  const name = text(body.name, 120);
  const email = text(body.email, 160).toLowerCase();
  const subject = text(body.subject, 160);
  const message = String(body.body || "").trim().slice(0, 4000);

  const errors = {};
  if (name.length < 2) errors.name = "invalid_name";
  if (!EMAIL.test(email)) errors.email = "invalid_email";
  if (subject.length < 2) errors.subject = "invalid_subject";
  if (message.length < 5) errors.body = "invalid_message";
  if (Object.keys(errors).length) return res.status(400).json({ error: "validation_failed", fields: errors });

  const doc = await Message.create({ name, email, subject, body: message, locale: body.locale === "en" ? "en" : "ar" });
  res.status(201).json({ ok: true, id: String(doc._id) });
}));

router.post("/subscribers", throttle(20, 60 * 60 * 1000), requireDb, asyncRoute(async (req, res) => {
  const email = text((req.body || {}).email, 160).toLowerCase();
  if (!EMAIL.test(email)) return res.status(400).json({ error: "invalid_email" });
  await Subscriber.updateOne(
    { email },
    { $setOnInsert: { email, locale: (req.body || {}).locale === "en" ? "en" : "ar", source: "site" } },
    { upsert: true }
  );
  res.status(201).json({ ok: true });
}));

/* ----------------------------------------------------------------- admin */
function admin(req, res, next) {
  const token = process.env.ADMIN_TOKEN;
  if (!token) return res.status(503).json({ error: "admin_disabled" });
  if (req.headers["x-admin-token"] !== token) return res.status(401).json({ error: "unauthorized" });
  return next();
}

router.get("/admin/enrollments", admin, requireDb, asyncRoute(async (req, res) => {
  const filter = {};
  const status = text(req.query.status, 20);
  const course = text(req.query.course, 80);
  if (status && STATUSES.indexOf(status) !== -1) filter.status = status;
  if (course) filter.courseSlug = course;
  const items = await Enrollment.find(filter).sort({ createdAt: -1 }).limit(200).lean();
  const counts = await Enrollment.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]);
  res.json({
    count: items.length,
    byStatus: counts.reduce((acc, row) => { acc[row._id] = row.n; return acc; }, {}),
    enrollments: items.map((row) => Object.assign(shape(row), { createdAt: row.createdAt }))
  });
}));

router.patch("/admin/enrollments/:reference", admin, requireDb, asyncRoute(async (req, res) => {
  const status = text((req.body || {}).status, 20);
  if (STATUSES.indexOf(status) === -1) return res.status(400).json({ error: "invalid_status" });
  const doc = await Enrollment.findOneAndUpdate(
    { reference: text(req.params.reference, 20) },
    { $set: { status } },
    { new: true }
  ).lean();
  if (!doc) return res.status(404).json({ error: "not_found" });
  res.json({ ok: true, enrollment: shape(doc) });
}));

/* ---------------------------------------------------------------- errors */
router.use((req, res) => {
  res.status(404).json({ error: "not_found", path: req.path });
});

router.use((error, req, res, next) => { // eslint-disable-line no-unused-vars
  const status = error && error.name === "ValidationError" ? 400 : 500;
  if (status === 500) console.error("[kouzina] route error:", error && error.message);
  res.status(status).json({
    error: status === 400 ? "validation_failed" : "server_error",
    detail: status === 400 ? error.message : undefined
  });
});

module.exports = router;
