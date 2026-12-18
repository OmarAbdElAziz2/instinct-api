"use strict";
/* Loads server/content.json into MongoDB. Safe to run more than once:
   content rows are upserted by their natural key, and learner records
   (enrolments, messages, subscribers) are never touched. */

const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const {
  Course, Instructor, Testimonial, Partner, SiteSetting
} = require("./models");

const content = JSON.parse(fs.readFileSync(path.join(__dirname, "content.json"), "utf8"));

async function upsert(Model, filter, doc) {
  return Model.updateOne(filter, { $set: doc }, { upsert: true });
}

async function seed() {
  for (const [index, t] of content.teachers.entries()) {
    await upsert(Instructor, { slug: t.slug }, {
      slug: t.slug, name: t.name, role: t.role, mono: t.mono, tone: t.tone || "",
      bio: t.bio, rating: t.rating, students: t.students,
      specialties: t.specialties, order: index
    });
  }

  for (const [index, c] of content.courses.entries()) {
    await upsert(Course, { slug: c.slug }, {
      slug: c.slug, category: c.category, level: c.level,
      title: c.title, summary: c.summary, description: c.description,
      art: c.art, price: c.price, oldPrice: c.oldPrice || 0,
      minutes: c.minutes, rating: c.rating, reviews: c.reviews,
      teacherSlug: c.teacher, learn: c.learn, lessons: c.lessons,
      published: true, order: index
    });
  }

  await Testimonial.deleteMany({});
  await Testimonial.insertMany(content.testimonials.map((t, i) => ({
    name: t.name, role: t.role, mono: t.mono, tone: t.tone || "",
    rating: t.rating || 5, body: t.body, order: i
  })));

  await Partner.deleteMany({});
  await Partner.insertMany(content.partners.map((p, i) => ({ name: p.name, icon: p.icon, order: i })));

  await upsert(SiteSetting, { key: "site" }, { key: "site", stats: content.stats, categories: content.categories });

  const counts = {
    instructors: await Instructor.countDocuments(),
    courses: await Course.countDocuments(),
    testimonials: await Testimonial.countDocuments(),
    partners: await Partner.countDocuments()
  };
  console.log("[kouzina] seeded", counts);
  return counts;
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error("MONGODB_URI is not set");
    process.exit(1);
  }
  await mongoose.connect(uri, { dbName: process.env.DB_NAME || "kouzina" });
  await seed();
  await mongoose.disconnect();
}

if (require.main === module) {
  main().catch((error) => {
    console.error("[kouzina] seed failed:", error.message);
    process.exit(1);
  });
}

module.exports = { seed };
