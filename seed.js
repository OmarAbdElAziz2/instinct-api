'use strict';

require('dotenv').config();

const bcrypt = require('bcryptjs');
const { APPS, connectAll, connection, closeAll } = require('./db');
const modelsFor = require('./models');

const OWNER_EMAIL = String(process.env.SEED_OWNER_EMAIL || '').trim().toLowerCase();
const OWNER_PASSWORD = String(process.env.SEED_OWNER_PASSWORD || '');
const OWNER_NAME = process.env.SEED_OWNER_NAME || 'Omar Abdelaziz';
const DEMO_PASSWORD = String(process.env.SEED_DEMO_PASSWORD || '');
const BCRYPT_ROUNDS = Number(process.env.BCRYPT_ROUNDS || 10);

const DEMO_EMAILS = {
  wird: 'demo@wird.app',
  devvault: 'demo@devvault.app',
  dukkan: 'demo@dukkan.app',
  masr: 'demo@masr.app',
};

function dayOffset(days) {
  return new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
}

async function upsertUser(User, { email, password, name, role }) {
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  return User.findOneAndUpdate(
    { email },
    { $set: { email, name, role, passwordHash }, $setOnInsert: { tokenVersion: 0 } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
}

async function seedWird({ Goal, Log }, users) {
  for (const user of [users.owner, users.demo]) {
    await Goal.findOneAndUpdate(
      { user: user._id },
      { $set: { dailyPages: 2, dailyMinutes: 20, reminderTime: '05:30', timezone: 'Africa/Cairo' } },
      { upsert: true, setDefaultsOnInsert: true }
    );
    await Log.deleteMany({ user: user._id });
  }

  const surahs = ['البقرة', 'آل عمران', 'الكهف', 'يس', 'الملك', 'الرحمن'];
  const demoLogs = [];
  for (let i = 0; i < 21; i += 1) {
    demoLogs.push({
      user: users.demo._id,
      date: dayOffset(i),
      pages: 2 + (i % 3),
      minutes: 15 + (i % 4) * 5,
      surah: surahs[i % surahs.length],
      fromAyah: 1 + i,
      toAyah: 20 + i,
      completed: i % 6 !== 5,
      note: i % 5 === 0 ? 'ورد الفجر قبل الشغل' : '',
    });
  }
  await Log.insertMany(demoLogs);

  await Log.insertMany([
    { user: users.owner._id, date: dayOffset(0), pages: 2, minutes: 20, surah: 'البقرة', fromAyah: 1, toAyah: 20, completed: true, note: 'الورد الأول' },
    { user: users.owner._id, date: dayOffset(1), pages: 3, minutes: 25, surah: 'آل عمران', fromAyah: 1, toAyah: 30, completed: true, note: '' },
  ]);
  return `wird: ${demoLogs.length + 2} logs, 2 goals`;
}

async function seedDevvault({ Snippet }, users) {
  await Snippet.deleteMany({ user: { $in: [users.owner._id, users.demo._id] } });
  const snippets = [
    {
      user: users.demo._id,
      title: 'Fetch with timeout and retry',
      description: 'AbortController based fetch wrapper with exponential backoff',
      language: 'javascript',
      tags: ['fetch', 'async', 'network'],
      favorite: true,
      code: `export async function fetchJson(url, { retries = 3, timeoutMs = 8000, ...init } = {}) {\n  for (let attempt = 0; attempt <= retries; attempt += 1) {\n    const controller = new AbortController();\n    const timer = setTimeout(() => controller.abort(), timeoutMs);\n    try {\n      const res = await fetch(url, { ...init, signal: controller.signal });\n      if (!res.ok) throw new Error(\`HTTP \${res.status}\`);\n      return await res.json();\n    } catch (err) {\n      if (attempt === retries) throw err;\n      await new Promise((r) => setTimeout(r, 300 * 2 ** attempt));\n    } finally {\n      clearTimeout(timer);\n    }\n  }\n}`,
    },
    {
      user: users.demo._id,
      title: 'Express async route guard',
      description: 'Wrap async handlers so rejected promises reach the error middleware',
      language: 'javascript',
      tags: ['express', 'node', 'middleware'],
      favorite: false,
      code: `const asyncHandler = (fn) => (req, res, next) =>\n  Promise.resolve(fn(req, res, next)).catch(next);\n\nmodule.exports = asyncHandler;`,
    },
    {
      user: users.demo._id,
      title: 'Mongoose lean pagination',
      description: 'Skip/limit pagination with a total count in one round trip',
      language: 'javascript',
      tags: ['mongoose', 'mongodb', 'api'],
      favorite: true,
      code: `async function paginate(Model, filter, page = 1, limit = 20) {\n  const skip = (page - 1) * limit;\n  const [items, total] = await Promise.all([\n    Model.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),\n    Model.countDocuments(filter),\n  ]);\n  return { items, total, page, pages: Math.ceil(total / limit) };\n}`,
    },
    {
      user: users.demo._id,
      title: 'JWT auth middleware',
      description: 'Bearer token check with expiry handling',
      language: 'javascript',
      tags: ['jwt', 'auth', 'security'],
      favorite: false,
      code: `const jwt = require('jsonwebtoken');\n\nmodule.exports = function requireAuth(secret) {\n  return (req, res, next) => {\n    const [scheme, token] = (req.headers.authorization || '').split(' ');\n    if (!token || scheme !== 'Bearer') return res.status(401).json({ error: 'missing_token' });\n    try {\n      req.user = jwt.verify(token, secret);\n      return next();\n    } catch (err) {\n      return res.status(401).json({ error: 'invalid_token' });\n    }\n  };\n};`,
    },
    {
      user: users.demo._id,
      title: 'CSS grid auto-fit cards',
      description: 'Responsive card grid without media queries',
      language: 'css',
      tags: ['css', 'layout', 'responsive'],
      favorite: false,
      code: `.grid {\n  display: grid;\n  gap: 1rem;\n  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));\n}`,
    },
    {
      user: users.demo._id,
      title: 'Debounce',
      description: 'Small debounce for search inputs',
      language: 'typescript',
      tags: ['utils', 'performance'],
      favorite: true,
      code: `export function debounce<T extends (...args: any[]) => void>(fn: T, ms = 300) {\n  let timer: ReturnType<typeof setTimeout>;\n  return (...args: Parameters<T>) => {\n    clearTimeout(timer);\n    timer = setTimeout(() => fn(...args), ms);\n  };\n}`,
    },
    {
      user: users.owner._id,
      title: 'Health check payload',
      description: 'What /health returns on this backend',
      language: 'json',
      tags: ['ops', 'api'],
      favorite: true,
      code: `{\n  "status": "ok",\n  "mongo": { "ready": true, "apps": { "wird": "connected" } }\n}`,
    },
  ];
  await Snippet.insertMany(snippets);
  return `devvault: ${snippets.length} snippets`;
}

async function seedDukkan({ Product, Cart, Order }, users) {
  await Order.deleteMany({ user: { $in: [users.owner._id, users.demo._id] } });
  await Cart.deleteMany({ user: { $in: [users.owner._id, users.demo._id] } });
  await Product.deleteMany({});

  const products = [
    { name: 'قهوة تركي محوجة 250 جم', slug: 'turkish-coffee-250g', description: 'بن تركي محوج على الطريقة المصرية، تحميص متوسط.', price: 180, stock: 40, category: 'قهوة', images: [] },
    { name: 'عسل نحل جبلي 1 كجم', slug: 'mountain-honey-1kg', description: 'عسل نحل طبيعي من سيناء، غير مبستر.', price: 950, stock: 12, category: 'عسل', images: [] },
    { name: 'تمر مجدول 1 كجم', slug: 'medjool-dates-1kg', description: 'تمر مجدول فاخر معبأ حديثًا.', price: 420, stock: 25, category: 'تمر', images: [] },
    { name: 'زيت زيتون بكر 1 لتر', slug: 'extra-virgin-olive-oil-1l', description: 'زيت زيتون بكر ممتاز من الساحل الشمالي.', price: 610, stock: 18, category: 'زيوت', images: [] },
    { name: 'بخور عود ملكي 50 جم', slug: 'royal-oud-bakhoor-50g', description: 'خلطة بخور عود فاخرة.', price: 340, stock: 30, category: 'بخور', images: [] },
    { name: 'شاي أسود فرط 500 جم', slug: 'black-loose-tea-500g', description: 'شاي أسود فرط كيني ناعم.', price: 240, stock: 50, category: 'شاي', images: [] },
    { name: 'مكسرات مشكلة 750 جم', slug: 'mixed-nuts-750g', description: 'لوز، كاجو، بندق وفستق محمص.', price: 780, stock: 15, category: 'مكسرات', images: [] },
    { name: 'صابون زيت زيتون بلدي 6 قطع', slug: 'olive-oil-soap-6-pack', description: 'صابون بلدي بالزيتون والغار.', price: 210, stock: 22, category: 'عناية', images: [] },
  ];
  const created = await Product.insertMany(products);

  const demoCart = [
    { product: created[1]._id, qty: 1 },
    { product: created[2]._id, qty: 2 },
  ];
  await Cart.create({ user: users.demo._id, items: demoCart });

  const items = [
    { product: created[0]._id, name: created[0].name, price: created[0].price, qty: 2 },
    { product: created[3]._id, name: created[3].name, price: created[3].price, qty: 1 },
  ];
  const subtotal = items.reduce((sum, i) => sum + i.price * i.qty, 0);
  await Order.create({
    reference: 'DK-DEMO0001',
    user: users.demo._id,
    items,
    subtotal,
    shipping: 50,
    total: subtotal + 50,
    status: 'shipped',
    customer: { name: 'Demo Customer', phone: '+201000000000', address: '12 Nile St', city: 'Cairo' },
  });
  return `dukkan: ${created.length} products, 1 cart, 1 order`;
}

async function seedMasr({ Article, Bookmark }, users) {
  await Bookmark.deleteMany({ user: { $in: [users.owner._id, users.demo._id] } });
  await Article.deleteMany({});
  const articles = [
    { title: 'الحكومة تعلن خطة جديدة لدعم التصنيع المحلي', slug: 'industrial-support-plan', category: 'اقتصاد', summary: 'حزمة حوافز جديدة للصناعات الصغيرة والمتوسطة تبدأ الشهر المقبل.', tags: ['اقتصاد', 'صناعة'], featured: true, body: 'أعلنت الحكومة اليوم عن خطة لدعم التصنيع المحلي تستهدف المصانع الصغيرة والمتوسطة، وتشمل تخفيضات في أسعار الطاقة وتسهيلات ائتمانية. وتستهدف الخطة زيادة الصادرات الصناعية بنسبة 15% خلال عام، مع فتح خطوط تمويل جديدة عبر البنوك العامة.\n\nوقال مسؤولون إن الخطة ستطبق على ثلاث مراحل، تبدأ بالقطاعات الغذائية والنسيجية، على أن تشمل المرحلة الثانية الصناعات الهندسية.' },
    { title: 'افتتاح المرحلة الأولى من الخط الرابع للمترو', slug: 'metro-line-4-phase-1', category: 'محليات', summary: 'المرحلة الأولى تربط وسط القاهرة بالعاصمة الإدارية.', tags: ['مترو', 'نقل'], featured: true, body: 'افتتحت وزارة النقل المرحلة الأولى من الخط الرابع للمترو، بطول 19 كيلومترًا و15 محطة. وتستهدف الوزارة نقل 500 ألف راكب يوميًا عند التشغيل الكامل، مع ربط الشبكة بالقطار الكهربائي الخفيف.\n\nوتتواصل أعمال المرحلة الثانية التي تربط المحطات بالمناطق السكنية الجديدة.' },
    { title: 'المنتخب الوطني يستعد لتصفيات كأس الأمم', slug: 'national-team-afcon-qualifiers', category: 'رياضة', summary: 'معسكر مغلق في القاهرة استعدادًا للمباراتين المقبلتين.', tags: ['كرة قدم', 'منتخب'], featured: false, body: 'بدأ المنتخب الوطني معسكرًا مغلقًا استعدادًا لمباراتي التصفيات المقبلة، بمشاركة 26 لاعبًا. وأعلن الجهاز الفني عن برنامج تدريبي مكثف يشمل مباراتين وديتين.\n\nومن المقرر أن يعلن المدير الفني القائمة النهائية بعد انتهاء المعسكر.' },
    { title: 'ارتفاع الصادرات الزراعية إلى 7 ملايين طن', slug: 'agricultural-exports-7m-tons', category: 'اقتصاد', summary: 'أرقام العام الحالي تسجل زيادة 12% عن العام الماضي.', tags: ['زراعة', 'تصدير'], featured: false, body: 'سجلت الصادرات الزراعية 7 ملايين طن منذ بداية العام، بزيادة 12% عن الفترة المماثلة من العام الماضي. وتصدرت الحمضيات والبطاطس قائمة المحاصيل المصدرة.\n\nوأشار التقرير إلى فتح أسواق جديدة في شرق آسيا وأمريكا اللاتينية.' },
    { title: 'جامعة القاهرة تطلق منصة تعليمية رقمية', slug: 'cairo-university-digital-platform', category: 'تعليم', summary: 'المنصة تخدم 200 ألف طالب في المرحلة الأولى.', tags: ['تعليم', 'تكنولوجيا'], featured: false, body: 'أطلقت جامعة القاهرة منصة تعليمية رقمية تغطي المواد الأساسية لجميع الكليات، وتشمل محاضرات مسجلة واختبارات إلكترونية. وتستهدف المنصة 200 ألف طالب في مرحلتها الأولى.\n\nوقال رئيس الجامعة إن المنصة ستتيح متابعة الحضور والدرجات إلكترونيًا.' },
    { title: 'مشروع جديد لتحلية مياه البحر في الساحل الشمالي', slug: 'desalination-north-coast', category: 'محليات', summary: 'طاقة إنتاجية 300 ألف متر مكعب يوميًا.', tags: ['مياه', 'مشروعات'], featured: false, body: 'بدأت أعمال إنشاء محطة تحلية مياه البحر بطاقة إنتاجية 300 ألف متر مكعب يوميًا، لتغذية مدن الساحل الشمالي ومحطات الكهرباء. ومن المقرر تشغيل المرحلة الأولى خلال 18 شهرًا.\n\nويعتمد المشروع على الطاقة الشمسية جزئيًا لتقليل تكلفة التشغيل.' },
    { title: 'البنك المركزي يثبت أسعار الفائدة', slug: 'central-bank-holds-rates', category: 'اقتصاد', summary: 'قرار التثبيت جاء بعد تراجع معدل التضخم الشهري.', tags: ['بنوك', 'فائدة'], featured: false, body: 'قررت لجنة السياسة النقدية بالبنك المركزي تثبيت أسعار الفائدة في اجتماعها الأخير، بعد تراجع معدل التضخم الشهري. وأشار البيان إلى استمرار متابعة السيولة المحلية وأسعار الصرف.\n\nوتوقع محللون تثبيتًا آخر في الاجتماع المقبل.' },
    { title: 'افتتاح معرض الكتاب بمشاركة 1200 دار نشر', slug: 'book-fair-1200-publishers', category: 'ثقافة', summary: 'المعرض يستمر أسبوعين ويضم برنامجًا ثقافيًا يوميًا.', tags: ['ثقافة', 'كتاب'], featured: false, body: 'افتتح معرض الكتاب بمشاركة 1200 دار نشر من 30 دولة، ويستمر أسبوعين مع برنامج ثقافي يومي يشمل ندوات وتوقيعات كتب.\n\nوخصص المعرض جناحًا كاملًا لكتب الأطفال والنشر الرقمي.' },
  ];
  const created = await Article.insertMany(
    articles.map((article, index) => ({
      ...article,
      source: 'مصر اليوم',
      author: 'غرفة تحرير مصر اليوم',
      imageUrl: '',
      publishedAt: new Date(Date.now() - index * 6 * 36e5),
      views: 40 + index * 17,
    }))
  );
  await Bookmark.create({ user: users.demo._id, article: created[0]._id });
  await Bookmark.create({ user: users.demo._id, article: created[2]._id });
  return `masr: ${created.length} articles, 2 bookmarks`;
}

const SEEDERS = {
  wird: seedWird,
  devvault: seedDevvault,
  dukkan: seedDukkan,
  masr: seedMasr,
};

async function run() {
  const requested = process.argv.includes('--app')
    ? process.argv[process.argv.indexOf('--app') + 1]
    : null;
  const targets = requested ? [requested] : APPS;
  for (const app of targets) {
    if (!APPS.includes(app)) throw new Error(`Unknown app "${app}". Use one of: ${APPS.join(', ')}`);
  }
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is not set');
  if (!OWNER_EMAIL || !OWNER_PASSWORD) {
    throw new Error('SEED_OWNER_EMAIL and SEED_OWNER_PASSWORD must be set to create the personal login');
  }
  if (!DEMO_PASSWORD) throw new Error('SEED_DEMO_PASSWORD must be set to create demo logins');

  await connectAll();
  const summary = [];

  for (const app of targets) {
    const models = modelsFor(app, connection(app));
    const owner = await upsertUser(models.User, {
      email: OWNER_EMAIL,
      password: OWNER_PASSWORD,
      name: OWNER_NAME,
      role: app === 'dukkan' || app === 'masr' ? 'admin' : 'owner',
    });
    const demo = await upsertUser(models.User, {
      email: DEMO_EMAILS[app],
      password: DEMO_PASSWORD,
      name: 'Demo User',
      role: 'demo',
    });
    const line = await SEEDERS[app](models, { owner, demo });
    summary.push(`[${app}] owner=${owner.email} demo=${demo.email} :: ${line}`);
  }

  console.log(summary.join('\n'));
  console.log('Seed complete.');
}

run()
  .then(() => closeAll())
  .then(() => process.exit(0))
  .catch(async (err) => {
    console.error('Seed failed:', err.message);
    await closeAll().catch(() => {});
    process.exit(1);
  });
