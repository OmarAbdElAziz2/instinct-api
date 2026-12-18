"use strict";
/* كوزينة — Mongoose models.
   One place for the whole data model: content that the site reads, and the
   records it writes (enrolments, messages, subscribers). */

const mongoose = require("mongoose");

const { Schema, model } = mongoose;

/* Arabic + English pair. Arabic is required, English optional per field. */
const bilingual = (required) => ({
  ar: { type: String, required: !!required, trim: true },
  en: { type: String, default: "", trim: true }
});

const LessonSchema = new Schema(
  {
    title: { type: bilingual(true), required: true },
    minutes: { type: Number, required: true, min: 1, max: 600 },
    free: { type: Boolean, default: false }
  },
  { _id: false }
);

const InstructorSchema = new Schema(
  {
    slug: { type: String, required: true, unique: true, index: true },
    name: { type: bilingual(true), required: true },
    role: { type: bilingual(true), required: true },
    mono: { type: String, required: true, maxlength: 2 },
    tone: { type: String, default: "" },
    bio: { type: bilingual(true), required: true },
    rating: { type: Number, default: 0, min: 0, max: 5 },
    students: { type: Number, default: 0, min: 0 },
    specialties: { ar: { type: [String], default: [] }, en: { type: [String], default: [] } },
    order: { type: Number, default: 0 }
  },
  { timestamps: true, collection: "kouzina_instructors" }
);

const CourseSchema = new Schema(
  {
    slug: { type: String, required: true, unique: true, index: true },
    category: { type: String, required: true, index: true },
    level: { type: String, required: true, enum: ["beginner", "intermediate", "advanced"] },
    title: { type: bilingual(true), required: true },
    summary: { type: bilingual(true), required: true },
    description: { type: bilingual(true), required: true },
    art: { type: String, default: "art-pot.svg" },
    price: { type: Number, required: true, min: 0 },
    oldPrice: { type: Number, default: 0, min: 0 },
    minutes: { type: Number, required: true, min: 1 },
    rating: { type: Number, default: 0, min: 0, max: 5 },
    reviews: { type: Number, default: 0, min: 0 },
    teacherSlug: { type: String, required: true, index: true },
    learn: { ar: { type: [String], default: [] }, en: { type: [String], default: [] } },
    lessons: { type: [LessonSchema], default: [] },
    seats: { type: Number, default: 6, min: 0 },
    published: { type: Boolean, default: true, index: true },
    order: { type: Number, default: 0 }
  },
  { timestamps: true, collection: "kouzina_courses" }
);

CourseSchema.virtual("lessonCount").get(function () {
  return this.lessons ? this.lessons.length : 0;
});

/* The site's main write: a seat on a course. */
const EnrollmentSchema = new Schema(
  {
    reference: { type: String, required: true, unique: true, index: true },
    courseSlug: { type: String, required: true, index: true },
    courseTitle: { type: String, default: "" },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, lowercase: true, trim: true, index: true },
    phone: { type: String, default: "", trim: true },
    coupon: { type: String, default: "", trim: true },
    price: { type: Number, default: 0, min: 0 },
    currency: { type: String, default: "EGP" },
    status: { type: String, enum: ["pending", "confirmed", "cancelled"], default: "pending", index: true },
    locale: { type: String, enum: ["ar", "en"], default: "ar" },
    note: { type: String, default: "", maxlength: 600 }
  },
  { timestamps: true, collection: "kouzina_enrollments" }
);

EnrollmentSchema.index({ courseSlug: 1, email: 1 }, { unique: true });

const ReviewSchema = new Schema(
  {
    courseSlug: { type: String, required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    rating: { type: Number, required: true, min: 1, max: 5 },
    body: { type: String, required: true, maxlength: 1200 },
    approved: { type: Boolean, default: false, index: true }
  },
  { timestamps: true, collection: "kouzina_reviews" }
);

const TestimonialSchema = new Schema(
  {
    name: { type: bilingual(true), required: true },
    role: { type: bilingual(true), required: true },
    mono: { type: String, default: "" },
    tone: { type: String, default: "" },
    rating: { type: Number, default: 5, min: 1, max: 5 },
    body: { type: bilingual(true), required: true },
    order: { type: Number, default: 0 }
  },
  { timestamps: true, collection: "kouzina_testimonials" }
);

const PartnerSchema = new Schema(
  {
    name: { type: bilingual(true), required: true },
    icon: { type: String, default: "bowl" },
    order: { type: Number, default: 0 }
  },
  { timestamps: true, collection: "kouzina_partners" }
);

const MessageSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, lowercase: true, trim: true },
    subject: { type: String, required: true, trim: true, maxlength: 160 },
    body: { type: String, required: true, maxlength: 4000 },
    locale: { type: String, enum: ["ar", "en"], default: "ar" },
    status: { type: String, enum: ["new", "read", "replied"], default: "new", index: true }
  },
  { timestamps: true, collection: "kouzina_messages" }
);

const SubscriberSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    locale: { type: String, enum: ["ar", "en"], default: "ar" },
    source: { type: String, default: "site" }
  },
  { timestamps: true, collection: "kouzina_subscribers" }
);

/* One row holds the numbers and taglines the site prints on the home page. */
const SiteSettingSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, default: "site" },
    stats: {
      type: [
        {
          value: { type: Number, required: true },
          suffix: { type: String, default: "" },
          decimals: { type: Number, default: 0 },
          label: { type: bilingual(true), required: true }
        }
      ],
      default: []
    },
    categories: { type: [{ slug: String, name: bilingual(true) }], default: [] }
  },
  { timestamps: true, collection: "kouzina_settings" }
);

module.exports = {
  Instructor: model("KouzinaInstructor", InstructorSchema),
  Course: model("KouzinaCourse", CourseSchema),
  Enrollment: model("KouzinaEnrollment", EnrollmentSchema),
  Review: model("KouzinaReview", ReviewSchema),
  Testimonial: model("KouzinaTestimonial", TestimonialSchema),
  Partner: model("KouzinaPartner", PartnerSchema),
  Message: model("KouzinaMessage", MessageSchema),
  Subscriber: model("KouzinaSubscriber", SubscriberSchema),
  SiteSetting: model("KouzinaSiteSetting", SiteSettingSchema)
};
