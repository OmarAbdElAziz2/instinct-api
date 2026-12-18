/**
 * Seed the Luadhan collections from data/site.js (the same content the static
 * build ships with). Idempotent: run it as often as you like.
 *
 *   MONGODB_URI=mongodb://… node server/seed.js
 */
'use strict';

require('dotenv').config();
const path = require('path');
const { connect, models } = require('./luadhan');
const data = require(path.join(__dirname, 'data', 'site.js'));

async function main() {
  await connect();
  const { Programme, Scholar, ClassSession, Project } = models;

  for (const p of data.programmes) {
    await Programme.updateOne(
      { slug: p.slug },
      {
        $set: {
          slug: p.slug,
          category: p.category,
          title: { ar: p.titleAr, en: p.titleEn },
          desc: { ar: p.descAr, en: p.descEn },
          startAt: new Date(p.startAt),
          endAt: p.endAt ? new Date(p.endAt) : null,
          place: { ar: p.placeAr, en: p.placeEn },
          price: p.price,
          seats: p.seats,
          taken: p.taken,
          featured: !!p.featured,
          published: true
        }
      },
      { upsert: true }
    );
  }

  for (let i = 0; i < data.scholars.length; i++) {
    const s = data.scholars[i];
    await Scholar.updateOne(
      { slug: s.slug },
      { $set: { slug: s.slug, name: { ar: s.nameAr, en: s.nameEn }, initials: s.initials, role: { ar: s.roleAr, en: s.roleEn }, bio: { ar: s.bioAr, en: s.bioEn }, subjects: { ar: s.subjectsAr, en: s.subjectsEn }, order: i } },
      { upsert: true }
    );
  }

  for (let i = 0; i < data.classes.length; i++) {
    const c = data.classes[i];
    await ClassSession.updateOne(
      { 'day.ar': c.dayAr, 'title.ar': c.titleAr },
      { $set: { day: { ar: c.dayAr, en: c.dayEn }, time: c.time, title: { ar: c.titleAr, en: c.titleEn }, teacher: c.teacher, room: { ar: c.roomAr, en: c.roomEn }, level: { ar: c.levelAr, en: c.levelEn }, order: i } },
      { upsert: true }
    );
  }

  for (const p of data.projects) {
    await Project.updateOne(
      { slug: p.slug },
      { $set: { slug: p.slug, title: { ar: p.titleAr, en: p.titleEn }, desc: { ar: p.descAr, en: p.descEn }, goal: p.goal, raised: p.raised, currency: 'EGP', active: true } },
      { upsert: true }
    );
  }

  console.log('[luadhan] seeded:', data.programmes.length, 'programmes,', data.scholars.length, 'scholars,', data.classes.length, 'classes,', data.projects.length, 'projects');
  return true;
}

module.exports = { main };
if (require.main === module) main().catch((err) => {
  console.error('[luadhan] seed failed:', err.message);
  process.exit(1);
});
