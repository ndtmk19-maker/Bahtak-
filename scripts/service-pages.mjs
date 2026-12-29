// صفحات الخدمات التي يقرؤها محرك البحث دون تشغيل التطبيق: /research و/slides و/exams
// تُكتب في dist بعد vite build. عدّل النصوص هنا فقط.
import fs from 'node:fs';
import path from 'node:path';

const DIST = path.resolve(import.meta.dirname, '..', 'dist');
const SITE = 'https://www.bahtek.site';

const pages = [
  {
    slug: 'research',
    start: 'research',
    nav: 'إعداد بحث جامعي',
    title: 'إعداد بحث جامعي جاهز للطباعة بالغلاف والخطة والهوامش | بحثك',
    description:
      'اكتب موضوع بحثك واحصل على بحث منظم: غلاف بشعار جامعتك، خطة مرقمة، مباحث ومطالب، هوامش ومراجع، ثم حمّله PDF أو Word. بالعربية والفرنسية والإنجليزية.',
    h1: 'بحثك الجامعي، من العنوان إلى الورقة المطبوعة',
    lead: 'اكتب الموضوع، فيقترح الموقع خطة ويكتب المباحث ويرتبها على صفحات A4. راجع النص وعدّله، ثم حمّله PDF أو Word.',
    cta: 'ابدأ بحثك',
    figure: `<div class="papers">
        <img src="/services/paper-3.jpg" width="794" height="1119" alt="صفحة من متن بحث بمبحث ومطلبين">
        <img src="/services/paper-2.jpg" width="794" height="1119" alt="صفحة خطة البحث مع أرقام الصفحات">
        <img src="/services/paper-1.jpg" width="794" height="1119" alt="صفحة غلاف بحث جامعي جزائري بعنوان التضخم وأثره على القدرة الشرائية">
      </div>`,
    caption: 'غلاف وخطة وصفحة متن من بحث تجريبي نسّقه الموقع.',
    stepsTitle: 'كيف تنجز البحث؟',
    steps: [
      ['املأ الغلاف', 'اختر الولاية والجامعة ليظهر الشعار، واكتب أسماء الطلبة والأستاذ المشرف والفوج والسنة الجامعية.'],
      ['اكتب الموضوع', 'اكتب العنوان وحده، أو ألصق خطة أستاذك ليلتزم بها البحث. وإذا كان نصك جاهزًا، ألصقه لينسّقه الموقع.'],
      ['راجع وعدّل', 'غيّر أي فقرة أو عنوان أو هامش، وشاهد النتيجة على ورقة A4 مباشرة.'],
      ['حمّل الملف', 'PDF للطباعة، أو Word إذا أردت مواصلة التعديل على الحاسوب.'],
    ],
    detailsTitle: 'ما الذي تجده في الملف؟',
    details: [
      ['غلاف رسمي', 'الجمهورية والوزارة والجامعة وشعارها، ثم العنوان والطلبة والمشرف.'],
      ['خطة مرقمة', 'المقدمة والمباحث والمطالب والخاتمة، وأمام كل عنوان رقم صفحته.'],
      ['هوامش في مكانها', 'كل هامش يظهر أسفل صفحته، مع قائمة المراجع في آخر البحث.'],
      ['دراسة حالة', 'أضف اسم مؤسسة إذا طلب الأستاذ جانبًا تطبيقيًا.'],
      ['ثلاث لغات', 'العربية، والفرنسية لإعداد exposé، والإنجليزية.'],
    ],
    faq: [
      ['هل أحتاج إلى حساب؟', 'لا. افتح الموقع وابدأ. يُحفظ بحثك في المتصفح نفسه على جهازك، لذلك حمّل نسخة منه قبل مسح بيانات المتصفح.'],
      ['هل المراجع صحيحة دائمًا؟', 'لا نضمن ذلك. الذكاء الاصطناعي قد يخطئ في معلومة أو مرجع، فتحقق من كل مرجع قبل تسليم البحث.'],
      ['كم عدد صفحات البحث؟', 'تحدد العدد الذي تريده، ويقترب الناتج منه. إضافة دراسة حالة قد تزيد البحث من صفحة إلى ثلاث صفحات.'],
      ['هل أستطيع تعديل البحث في Word؟', 'نعم. ملف Word قابل للتعديل بالكامل.'],
    ],
  },
  {
    slug: 'slides',
    start: 'slides',
    nav: 'عروض PowerPoint',
    title: 'إنشاء عرض PowerPoint لبحث جامعي بالعربية والفرنسية | بحثك',
    description:
      'حوّل موضوعك أو نص بحثك إلى عرض PowerPoint منظم: غلاف وخطة وإشكالية وشرائح محتوى وخاتمة. ملف PPTX قابل للتعديل، بالعربية والفرنسية والإنجليزية.',
    h1: 'عرض PowerPoint مرتب من موضوع بحثك',
    lead: 'اكتب الموضوع أو ألصق نص بحثك، فيقسمه الموقع إلى شرائح قصيرة وواضحة. حمّل ملف PowerPoint وعدّله كما تريد.',
    cta: 'أنشئ عرضك',
    figure: `<div class="deck">
        <img src="/services/slide-1.jpg" width="1243" height="697" alt="شريحة غلاف لعرض عن التضخم وأثره على القدرة الشرائية">
        <img src="/services/slide-2.jpg" width="1243" height="697" alt="شريحة خطة العرض بخمسة عناصر">
        <img src="/services/slide-4.jpg" width="1243" height="697" alt="شريحة تقارن بين ثلاثة أنواع من التضخم">
      </div>`,
    caption: 'ثلاث شرائح من عرض تجريبي أنشأه الموقع من نص بحث.',
    stepsTitle: 'كيف تنشئ العرض؟',
    steps: [
      ['اختر البداية', 'موضوع يكتبه الذكاء الاصطناعي، أو مسودة جاهزة تلصقها أنت.'],
      ['حدد حجم العرض', 'عرض مختصر أو عادي أو موسّع، حسب الوقت الذي أعطاه لك الأستاذ.'],
      ['اختر القالب', 'اترك الموقع يختار قالبًا يناسب تخصصك، أو غيّره بنفسك.'],
      ['حمّل PowerPoint', 'افتح الملف وعدّل النصوص والألوان قبل يوم العرض.'],
    ],
    detailsTitle: 'ما الذي تجده في العرض؟',
    details: [
      ['بداية واضحة', 'غلاف باسمك وجامعتك، ثم الخطة والمقدمة والإشكالية.'],
      ['شرائح غير مزدحمة', 'نقاط قصيرة ومقارنات وجداول بدل فقرات طويلة يصعب قراءتها.'],
      ['صور مناسبة', 'يمكن إضافة صور من Pixabay حسب موضوع الشريحة، أو إيقافها.'],
      ['ملاحظات للمتحدث', 'نص القسم كاملًا، تستعين به أثناء الشرح ولا يظهر على الشريحة.'],
      ['اتجاه صحيح', 'من اليمين إلى اليسار في العربية، ومن اليسار إلى اليمين في الفرنسية والإنجليزية.'],
    ],
    faq: [
      ['هل أستطيع تعديل الشرائح؟', 'نعم. تحصل على ملف PPTX فيه نصوص وعناصر قابلة للتعديل، وليس صورًا.'],
      ['عندي بحث جاهز، هل أحوّله إلى عرض؟', 'نعم. اختر «من المسودة» وألصق النص، فيوزعه الموقع على الشرائح.'],
      ['هل يناسب المذكرة والمناقشة؟', 'يعطيك هيكلًا جيدًا للبداية. راجع المحتوى وأضف نتائجك الخاصة قبل المناقشة.'],
      ['هل أحتاج إلى حساب؟', 'لا. يُحفظ العرض في متصفحك، ويمكنك العودة إليه من الجهاز نفسه.'],
    ],
  },
  {
    slug: 'exams',
    start: 'study',
    nav: 'مساعد الامتحانات',
    title: 'مراجعة الامتحانات: ملخصات وكويزات وبطاقات من درسك | بحثك',
    description:
      'ارفع درسك PDF أو Word أو صورة من كراسك، واحصل على ملخص وكويز وبطاقات مراجعة وامتحان تجريبي على 20. لطلبة الجامعة، بالعربية والفرنسية والإنجليزية.',
    h1: 'راجع من درسك أنت، لا من ملخصات عامة',
    lead: 'ارفع المحاضرة أو صوّر كراسك. يستخرج الموقع منها ملخصًا وأسئلة وبطاقات، ثم يريك ما تحتاج إلى مراجعته.',
    cta: 'ابدأ المراجعة',
    figure: `<div class="study">
        <img src="/services/exam-quiz.jpg" width="716" height="1040" alt="سؤال اختيار من متعدد مع التصحيح والشرح">
        <img src="/services/exam-summary.jpg" width="716" height="1040" alt="ملخص درس التضخم بأفكار قصيرة">
      </div>`,
    caption: 'سؤال مصحح وملخص من درس تجريبي.',
    stepsTitle: 'كيف تراجع؟',
    steps: [
      ['أدخل درسك', 'ملف PDF أو Word أو PowerPoint، أو صورة، أو تسجيل صوتي. ويمكنك كتابة عنوان الدرس فقط.'],
      ['اختر ما تريد', 'ملخص، كويز، بطاقات، خريطة ذهنية، أو امتحان تجريبي.'],
      ['ادرس وصحح', 'في وضع التدريب ترى التصحيح والشرح بعد كل سؤال، وتُحفظ أخطاؤك لتعود إليها.'],
    ],
    detailsTitle: 'أدوات المراجعة',
    details: [
      ['ملخصات بأكثر من شكل', 'سريع، مفصل، تعاريف فقط، قوانين، أو صفحة واحدة لليلة الامتحان.'],
      ['كويزات متنوعة', 'اختيار من متعدد، صح أو خطأ، ملء فراغ، أسئلة مفتوحة وتمارين.'],
      ['بطاقات للحفظ', 'تعود إليك البطاقة قبل أن تنساها، حسب إجاباتك السابقة.'],
      ['امتحان تجريبي على 20', 'بوقت محدد وتصحيح، لتعرف مستواك قبل الامتحان الحقيقي.'],
      ['معلم تسأله', 'يشرح لك من درسك، بالعربية المبسطة أو الدارجة أو الفرنسية.'],
    ],
    faq: [
      ['هل يقرأ صورة الكراس؟', 'نعم، إذا كان الخط واضحًا والصورة غير مظلمة. راجع النص المستخرج قبل أن تعتمد عليه.'],
      ['هل العلامة التجريبية تتوقع علامتي؟', 'لا. هي تساعدك على معرفة ما فهمته وما بقي، ولا تعني أن الامتحان الحقيقي سيكون مثلها.'],
      ['هل أراجع دون ملف؟', 'نعم، اكتب عنوان الدرس فقط. لكن الملف يجعل الأسئلة أقرب إلى ما شرحه أستاذك.'],
      ['أين تُحفظ دروسي؟', 'في متصفحك على هذا الجهاز. وعندما تطلب ملخصًا أو أسئلة، تُرسل المقاطع اللازمة إلى خدمة الذكاء الاصطناعي.'],
    ],
  },
];

const css = `
:root{color-scheme:dark;--ground:#09090b;--raised:#141416;--ink:#f4f4f5;--soft:#b4b4bd;--line:rgba(255,255,255,.13);--gold:#fbbf24}
*{box-sizing:border-box}
html{scroll-behavior:smooth;-webkit-text-size-adjust:100%}
body{margin:0;background:var(--ground);color:var(--ink);font:400 1.0625rem/1.9 'IBM Plex Sans Arabic',Tahoma,system-ui,sans-serif;overflow-x:hidden}
.wrap{width:min(70rem,100% - 2.5rem);margin-inline:auto}
a{color:inherit;text-underline-offset:.3em}
:focus-visible{outline:2px solid var(--gold);outline-offset:4px;border-radius:.3rem}
h1,h2{font-family:Amiri,'Traditional Arabic',serif;font-weight:700;line-height:1.35;text-wrap:balance;margin:0}
h1{font-size:clamp(2.3rem,1.5rem + 3.2vw,3.9rem)}
h2{font-size:clamp(1.8rem,1.4rem + 1.4vw,2.5rem)}
h3{font-size:1.125rem;font-weight:700;line-height:1.6;margin:0}
p{margin:0;text-wrap:pretty}
header{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.25rem 2rem;padding-block:1.1rem}
.brand{display:flex;align-items:center;gap:.7rem;font:700 1.25rem/1.4 Amiri,serif;text-decoration:none}
.brand img{border-radius:.7rem}
header nav,footer nav{display:flex;flex-wrap:wrap;gap:0 1.4rem;font-size:.95rem;color:var(--soft)}
header nav a,footer a{display:inline-block;padding:.55rem 0;text-decoration:none}
header nav a:hover,footer a:hover{color:var(--ink);text-decoration:underline}
[aria-current]{color:var(--ink);font-weight:700}
.hero{display:grid;gap:3rem;align-items:center;padding-block:clamp(2rem,5vw,4.5rem)}
.lead{color:var(--soft);font-size:1.18rem;max-width:34rem;margin-block:1.1rem 1.9rem}
.cta{display:inline-block;background:var(--ink);color:#09090b;font-weight:700;font-size:1.1rem;line-height:1.5;padding:.95rem 2.1rem;border-radius:999px;text-decoration:none;transition:background .2s}
.cta:hover{background:#fff;box-shadow:0 0 0 4px rgba(255,255,255,.14)}
figure{margin:0;min-width:0}
figure img{display:block;height:auto}
figcaption{color:var(--soft);font-size:.9rem;margin-top:1.1rem;text-align:center}
.papers{position:relative;aspect-ratio:1/.86}
.papers img{position:absolute;width:52%;top:0;border-radius:.25rem;box-shadow:0 1.2rem 2.6rem rgba(0,0,0,.6)}
.papers img:nth-child(1){left:0;top:11%}
.papers img:nth-child(2){left:24%;top:5.5%}
.papers img:nth-child(3){left:48%}
.deck{display:grid;grid-template-columns:1fr 1fr;gap:.8rem}
.deck img{width:100%;border-radius:.5rem}
.deck img:first-child{grid-column:1/-1}
.study{display:grid;grid-template-columns:1fr 1fr;gap:.9rem;max-width:36rem;margin-inline:auto}
.study img{width:100%;border-radius:1rem;border:1px solid var(--line)}
.study img:last-child{margin-top:2.4rem}
section{padding-block:clamp(2.75rem,6vw,4.75rem);border-top:1px solid var(--line)}
section .soft,section dd,section li p{color:var(--soft)}
ol{list-style:none;counter-reset:s;margin:2rem 0 0;padding:0;display:grid;gap:1.9rem 2.5rem}
ol li{counter-increment:s}
ol li::before{content:counter(s);display:block;font:700 2rem/1.3 Amiri,serif;color:var(--gold)}
.split{display:grid;gap:1.75rem 4rem}
dl{margin:0}
dl div{padding-block:1rem;border-bottom:1px solid var(--line)}
dl div:first-child{padding-top:.3rem}
dl div:last-child{border-bottom:0}
dt{font-weight:700}
dd{margin:0}
details{border-bottom:1px solid var(--line)}
details:last-child{border-bottom:0}
summary{cursor:pointer;font-weight:700;padding-block:1rem;line-height:1.7}
details p{color:var(--soft);padding-bottom:1.2rem;max-width:42rem}
.end{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:1.5rem}
footer{border-top:1px solid var(--line);padding-block:1.3rem 2rem;color:var(--soft);font-size:.92rem;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:.4rem 2rem}
@media(max-width:30rem){header nav{gap:0 1rem;font-size:.86rem}}
@media(min-width:40rem){ol{grid-template-columns:1fr 1fr}}
@media(min-width:58rem){
.hero{grid-template-columns:1fr 1.08fr}
ol{grid-template-columns:repeat(var(--n),1fr)}
.split{grid-template-columns:1fr 1.7fr}
}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}.cta{transition:none}}
`;

const esc = (s) => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

function render(p) {
  const url = `${SITE}/${p.slug}`;
  const start = `/?start=${p.start}`;
  const links = pages
    .map((o) => `<a href="/${o.slug}"${o === p ? ' aria-current="page"' : ''}>${o.nav}</a>`)
    .join('');
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: p.title,
    description: p.description,
    url,
    inLanguage: 'ar',
    isPartOf: { '@type': 'WebSite', name: 'بحثك', url: `${SITE}/` },
  };
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(p.title)}</title>
<meta name="description" content="${esc(p.description)}">
<meta name="robots" content="index, follow, max-image-preview:large">
<meta name="theme-color" content="#09090b">
<link rel="canonical" href="${url}">
<link rel="icon" type="image/png" sizes="48x48" href="/favicon-48x48.png?v=2">
<link rel="apple-touch-icon" href="/apple-touch-icon.png?v=2">
<meta property="og:type" content="website">
<meta property="og:site_name" content="بحثك">
<meta property="og:locale" content="ar_AR">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${esc(p.title)}">
<meta property="og:description" content="${esc(p.description)}">
<meta property="og:image" content="${SITE}/app_icon.png?v=2">
<meta name="twitter:card" content="summary">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Amiri:wght@700&family=IBM+Plex+Sans+Arabic:wght@400;700&display=swap">
<style>${css}</style>
</head>
<body>
<header class="wrap">
  <a class="brand" href="/"><img src="/apple-touch-icon.png?v=2" width="40" height="40" alt="">بحثك</a>
  <nav aria-label="الخدمات">${links}</nav>
</header>
<main>
  <div class="wrap hero">
    <div>
      <h1>${p.h1}</h1>
      <p class="lead">${p.lead}</p>
      <a class="cta" href="${start}">${p.cta}</a>
    </div>
    <figure>
      ${p.figure}
      <figcaption>${p.caption}</figcaption>
    </figure>
  </div>
  <section><div class="wrap">
    <h2>${p.stepsTitle}</h2>
    <ol style="--n:${p.steps.length}">
      ${p.steps.map(([t, d]) => `<li><h3>${t}</h3><p>${d}</p></li>`).join('\n      ')}
    </ol>
  </div></section>
  <section><div class="wrap split">
    <h2>${p.detailsTitle}</h2>
    <dl>
      ${p.details.map(([t, d]) => `<div><dt>${t}</dt><dd>${d}</dd></div>`).join('\n      ')}
    </dl>
  </div></section>
  <section><div class="wrap split">
    <h2>أسئلة شائعة</h2>
    <div>
      ${p.faq.map(([q, a], i) => `<details${i ? '' : ' open'}><summary>${q}</summary><p>${a}</p></details>`).join('\n      ')}
    </div>
  </div></section>
  <section><div class="wrap end">
    <h2>جاهز؟ لا تحتاج إلى تسجيل.</h2>
    <a class="cta" href="${start}">${p.cta}</a>
  </div></section>
</main>
<footer class="wrap">
  <span>بحثك © 2026</span>
  <nav aria-label="روابط الموقع"><a href="/">الصفحة الرئيسية</a><a href="/privacy">سياسة الخصوصية</a></nav>
</footer>
</body>
</html>
`;
}

for (const p of pages) {
  fs.mkdirSync(path.join(DIST, p.slug), { recursive: true });
  fs.writeFileSync(path.join(DIST, p.slug, 'index.html'), render(p), 'utf8');
}
console.log(`[service-pages] ${pages.map((p) => `/${p.slug}`).join(' ')}`);
