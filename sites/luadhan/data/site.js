/* ==========================================================================
   Luadhan — site content (bilingual). This file is the seed for both the
   static demo (localStorage) and the Express API (server/seed.js).
   Every text value is { ar, en }.
   ========================================================================== */
(function (root) {
  var data = {
    site: {
      nameAr: 'اللؤذن',
      nameEn: 'Al Luadhan',
      taglineAr: 'مركز إسلامي مجتمعي',
      taglineEn: 'Community Islamic Center',
      city: 'cairo',
      phone: '+20 100 000 0000',
      email: 'info@luadhan.org',
      addressAr: 'شارع الجمهورية، شبين القناطر، القليوبية',
      addressEn: 'El-Gomhoreya St, Shibin El-Qanater, Qalyubia',
      hoursAr: 'يوميًا من الفجر إلى العشاء',
      hoursEn: 'Daily, from Fajr to Isha',
      currencyAr: 'ج.م',
      currencyEn: 'EGP',
      founded: 1998
    },

    stats: [
      { value: 28, suffixAr: 'عامًا', suffixEn: 'yrs', labelAr: 'عامًا من الخدمة', labelEn: 'years of service' },
      { value: 1240, suffixAr: 'طالب', suffixEn: 'students', labelAr: 'طالبًا في الحلقات', labelEn: 'students in circles' },
      { value: 42, suffixAr: 'حلقة', suffixEn: 'circles', labelAr: 'حلقة أسبوعية', labelEn: 'weekly circles' },
      { value: 16, suffixAr: 'عالمًا', suffixEn: 'scholars', labelAr: 'عالمًا ومدرّسًا', labelEn: 'scholars and teachers' }
    ],

    programmes: [
      {
        slug: 'quran-circle', category: 'quran', featured: true,
        titleAr: 'حلقة تحفيظ القرآن الكريم', titleEn: 'Qur’an memorisation circle',
        descAr: 'حلقة يومية بعد صلاة العصر لحفظ كتاب الله وتثبيته، بإشراف مدرّس لكل عشرة طلاب، ومتابعة أسبوعية للوالدين.',
        descEn: 'A daily circle after Asr for memorising and consolidating the Qur’an, one teacher for every ten students, with a weekly progress note for parents.',
        startAt: '2026-12-19T15:45:00+02:00', endAt: '2026-12-19T17:15:00+02:00',
        placeAr: 'قاعة القرآن — الدور الأول', placeEn: 'Qur’an hall, first floor',
        price: 0, seats: 120, taken: 94
      },
      {
        slug: 'weekly-majlis', category: 'lecture', featured: true,
        titleAr: 'مجلس العلم الأسبوعي', titleEn: 'The weekly majlis of knowledge',
        descAr: 'درس أسبوعي في التفسير والفقه يقدّمه علماء المركز، يتبعه سؤال وجواب ومجلس ذكر، ويُبثّ مباشرةً لمن لا يستطيع الحضور.',
        descEn: 'A weekly lesson in tafsir and fiqh given by the center’s scholars, followed by questions and dhikr, streamed live for those who cannot attend.',
        startAt: '2026-12-24T19:30:00+02:00', endAt: '2026-12-24T21:00:00+02:00',
        placeAr: 'المسجد الكبير', placeEn: 'The main prayer hall',
        price: 0, seats: 300, taken: 176
      },
      {
        slug: 'tajweed-youth', category: 'class', featured: true,
        titleAr: 'دورة التجويد للناشئين', titleEn: 'Tajweed course for young reciters',
        descAr: 'ثمانية لقاءات عملية في أحكام التلاوة ومخارج الحروف، مع تصحيح فردي للتلاوة وشهادة حضور في نهاية الدورة.',
        descEn: 'Eight practical sessions on the rules of recitation and articulation, with one-to-one correction and a certificate of attendance.',
        startAt: '2026-12-26T16:00:00+02:00', endAt: '2026-12-26T17:30:00+02:00',
        placeAr: 'قاعة التدريس B', placeEn: 'Teaching room B',
        price: 150, seats: 30, taken: 22
      },
      {
        slug: 'family-forum', category: 'family', featured: false,
        titleAr: 'ملتقى الأسرة المسلمة', titleEn: 'Muslim family forum',
        descAr: 'لقاء شهري للأسرة: محاضرة للكبار، وورشة وألعاب للأطفال في نفس الوقت، مع استراحة ضيافة بين الصلاتين.',
        descEn: 'A monthly gathering for the family: a talk for adults and a workshop with games for children at the same time, with refreshments between the two prayers.',
        startAt: '2026-12-31T17:30:00+02:00', endAt: '2026-12-31T20:00:00+02:00',
        placeAr: 'الساحة الداخلية', placeEn: 'The inner courtyard',
        price: 0, seats: 200, taken: 88
      },
      {
        slug: 'umrah-youth', category: 'trip', featured: false,
        titleAr: 'رحلة العمرة للشباب', titleEn: 'Youth Umrah journey',
        descAr: 'خمسة أيام بمكة والمدينة لطلاب الحلقات، تشمل الإقامة والانتقالات وبرنامجًا إيمانيًا مصاحبًا، بعدد مقاعد محدود.',
        descEn: 'Five days in Makkah and Madinah for circle students, including accommodation, transfers and a companion programme. Limited seats.',
        startAt: '2027-01-14T06:00:00+02:00', endAt: '2027-01-19T22:00:00+02:00',
        placeAr: 'الانطلاق من المركز', placeEn: 'Departure from the center',
        price: 8500, seats: 40, taken: 31
      },
      {
        slug: 'quran-night', category: 'quran', featured: false,
        titleAr: 'ليلة القرآن', titleEn: 'Night of the Qur’an',
        descAr: 'ليلة تلاوة متصلة من المغرب إلى العشاء يقرأ فيها طلاب الحلقات وأئمة المركز، يتبعها إفطار خفيف.',
        descEn: 'An evening of continuous recitation from Maghrib to Isha by circle students and the center’s imams, followed by a light meal.',
        startAt: '2027-01-08T17:15:00+02:00', endAt: '2027-01-08T19:45:00+02:00',
        placeAr: 'المسجد الكبير', placeEn: 'The main prayer hall',
        price: 0, seats: 300, taken: 210
      },
      {
        slug: 'summer-camp', category: 'youth', featured: false,
        titleAr: 'المخيم الصيفي للأطفال', titleEn: 'Children’s summer camp',
        descAr: 'أسبوعان من القرآن والرياضة والرحلات والأنشطة الفنية للأطفال من 7 إلى 13 سنة، بإشراف مربّين معتمدين.',
        descEn: 'Two weeks of Qur’an, sport, trips and art for children aged 7 to 13, supervised by certified mentors.',
        startAt: '2027-06-20T08:30:00+02:00', endAt: '2027-07-03T14:00:00+02:00',
        placeAr: 'الملعب والساحة', placeEn: 'Field and courtyard',
        price: 900, seats: 80, taken: 12
      },
      {
        slug: 'sisters-halaqa', category: 'class', featured: false,
        titleAr: 'حلقة الأخوات', titleEn: 'Sisters’ circle',
        descAr: 'حلقة أسبوعية للأخوات في التفسير والفقه، تُقدّمها الشيخة مريم الأنصاري، مع مساحة للأسئلة الخاصة.',
        descEn: 'A weekly circle for sisters in tafsir and fiqh led by Sheikhah Mariam Al-Ansari, with room for private questions.',
        startAt: '2026-12-22T10:00:00+02:00', endAt: '2026-12-22T11:30:00+02:00',
        placeAr: 'قاعة الأخوات', placeEn: 'Sisters’ hall',
        price: 0, seats: 60, taken: 47
      }
    ],

    scholars: [
      { slug: 'abdulrahman', nameAr: 'الشيخ عبد الرحمن الحسيني', nameEn: 'Sheikh Abdulrahman Al-Husseini', initials: 'ع', roleAr: 'إمام وخطيب المركز', roleEn: 'Imam and khateeb', bioAr: 'أزهري، درس التفسير وعلوم القرآن، ويخطب بالمركز منذ 2011.', bioEn: 'Al-Azhar graduate in tafsir and Qur’anic sciences, khateeb at the center since 2011.', subjectsAr: 'التفسير', subjectsEn: 'Tafsir' },
      { slug: 'mariam', nameAr: 'الشيخة مريم الأنصاري', nameEn: 'Sheikhah Mariam Al-Ansari', initials: 'م', roleAr: 'أستاذة الفقه والأسرة', roleEn: 'Teacher of fiqh and family', bioAr: 'متخصصة في فقه الأسرة وفقه المرأة، وتشرف على حلقات الأخوات.', bioEn: 'Specialist in family and women’s fiqh, and supervisor of the sisters’ circles.', subjectsAr: 'الفقه', subjectsEn: 'Fiqh' },
      { slug: 'ahmed', nameAr: 'الشيخ أحمد الطيب', nameEn: 'Sheikh Ahmed Al-Tayeb', initials: 'أ', roleAr: 'مدرّس التجويد والقراءات', roleEn: 'Teacher of tajweed and qira’at', bioAr: 'مجاز في القراءات العشر، ويشرف على تصحيح التلاوة في الحلقات.', bioEn: 'Licensed in the ten recitations, supervising recitation correction across the circles.', subjectsAr: 'التجويد', subjectsEn: 'Tajweed' },
      { slug: 'youssef', nameAr: 'الشيخ يوسف البدوي', nameEn: 'Sheikh Youssef Al-Badawi', initials: 'ي', roleAr: 'مدرّس السيرة والحديث', roleEn: 'Teacher of seerah and hadith', bioAr: 'يعمل على تبسيط السيرة للناشئين، ويقدّم برنامج الحديث الأسبوعي.', bioEn: 'Makes the Prophet’s biography accessible to young people, and leads the weekly hadith programme.', subjectsAr: 'السيرة', subjectsEn: 'Seerah' }
    ],

    classes: [
      { dayAr: 'السبت', dayEn: 'Saturday', time: '15:45', titleAr: 'حلقة التحفيظ — المستوى الأول', titleEn: 'Memorisation circle, level 1', teacher: 'ahmed', roomAr: 'قاعة القرآن', roomEn: 'Qur’an hall', levelAr: 'مبتدئ', levelEn: 'Beginner' },
      { dayAr: 'الأحد', dayEn: 'Sunday', time: '19:30', titleAr: 'تفسير جزء عمّ', titleEn: 'Tafsir of Juz’ Amma', teacher: 'abdulrahman', roomAr: 'المسجد الكبير', roomEn: 'Main hall', levelAr: 'متوسط', levelEn: 'Intermediate' },
      { dayAr: 'الثلاثاء', dayEn: 'Tuesday', time: '10:00', titleAr: 'فقه الأسرة — للأخوات', titleEn: 'Family fiqh, for sisters', teacher: 'mariam', roomAr: 'قاعة الأخوات', roomEn: 'Sisters’ hall', levelAr: 'جميع المستويات', levelEn: 'All levels' },
      { dayAr: 'الخميس', dayEn: 'Thursday', time: '17:00', titleAr: 'أحكام التجويد العملية', titleEn: 'Practical tajweed', teacher: 'ahmed', roomAr: 'قاعة التدريس B', roomEn: 'Teaching room B', levelAr: 'متقدم', levelEn: 'Advanced' },
      { dayAr: 'الجمعة', dayEn: 'Friday', time: '20:15', titleAr: 'مجلس السيرة النبوية', titleEn: 'Seerah majlis', teacher: 'youssef', roomAr: 'المسجد الكبير', roomEn: 'Main hall', levelAr: 'مفتوح', levelEn: 'Open' }
    ],

    projects: [
      { slug: 'student-sponsor', titleAr: 'كفالة طالب علم', titleEn: 'Sponsor a student of knowledge', descAr: 'تغطية مصروفات طالب في حلقات التحفيظ لمدة عام: كتب، ومواصلات، وإعانة شهرية.', descEn: 'Cover one student’s year in the memorisation circles: books, transport and a monthly stipend.', goal: 240000, raised: 168500 },
      { slug: 'hall-restore', titleAr: 'ترميم قاعة الصلاة', titleEn: 'Restore the prayer hall', descAr: 'عزل السطح وتجديد السجاد وتهوية القاعة قبل صيف العام القادم.', descEn: 'Roof insulation, new carpet and ventilation for the hall before next summer.', goal: 600000, raised: 214000 },
      { slug: 'food-basket', titleAr: 'سلة الغذاء الشهرية', titleEn: 'Monthly food basket', descAr: 'سلة غذاء أساسية لأسرة محتاجة كل شهر، تُوزّع عبر لجنة الزكاة بالمركز.', descEn: 'A basic monthly food basket for a family in need, distributed by the center’s zakat committee.', goal: 120000, raised: 94600 }
    ],

    zakat: {
      nisabGold: 5950,
      nisabSilver: 420,
      noteAr: 'قيمة النصاب محسوبة على سعر جرام الذهب عيار 21 وقت آخر تحديث، وهي قابلة للتعديل يدويًا. راجع عالمًا أو جهة الإفتاء قبل إخراج زكاة مالك.',
      noteEn: 'The nisab is based on the price of 21k gold at the last update, and can be edited by hand. Check with a scholar or your local fatwa body before paying.'
    }
  };

  if (typeof module === 'object' && module.exports) module.exports = data;
  else root.LUADHAN_DATA = data;
})(typeof self !== 'undefined' ? self : this);
