export type Messages = {
  locale: 'fa' | 'en';
  dir: 'rtl' | 'ltr';
  brand: string;
  brandLatin: string;
  tagline: string;
  nav: {
    search: string;
    browse: string;
    alphabet: string;
    converter: string;
    phrases: string;
    loanwords: string;
    about: string;
    contribute: string;
    app: string;
  };
  theme: {
    toggle: string;
    light: string;
    dark: string;
  };
  langSwitch: {
    label: string;
    fa: string;
    en: string;
  };
  home: {
    title: string;
    description: string;
    trustLine: string;
    searchPlaceholder: string;
    searchHint: string;
    loading: string;
    empty: string;
    draft: string;
    both: string;
  };
  browse: {
    title: string;
    description: string;
    placeholder: string;
    loading: string;
    empty: string;
  };
  entry: {
    draftNote: string;
    senses: string;
    back: string;
  };
  about: {
    title: string;
    description: string;
    lead: string;
    sections: { heading: string; body: string }[];
    contributeLink: string;
    license: string;
  };
  contribute: {
    title: string;
    description: string;
    lead: string;
    ways: { title: string; body: string }[];
    cta: string;
    ctaNote: string;
  };
  footer: {
    developedBy: string;
    aytronic: string;
    blurb: string;
    explore: string;
    guides: string;
  };
  ui: {
    skipToContent: string;
    menuOpen: string;
    menuClose: string;
    quickSearchTrigger: string;
    quickSearchPlaceholder: string;
    quickSearchRecent: string;
    quickSearchClearRecent: string;
    quickSearchClose: string;
    quickSearchNoResults: string;
    notebookTitle: string;
    notebookEmpty: string;
    notebookEmptyHint: string;
    notebookSave: string;
    notebookSaved: string;
    notebookRemove: string;
    notebookCopyAll: string;
    notebookCopiedAll: string;
    discoveryEyebrow: string;
    discoveryShuffle: string;
    discoveryOpenEntry: string;
    discoveryCopy: string;
    filterAll: string;
    filterReviewed: string;
    filterStartsWith: string;
    keyboardLabel: string;
    verified: string;
    resultsCount: string;
    retry: string;
    tryConverter: string;
    clearSearch: string;
    recentSearches: string;
    starterQueries: string;
    copied: string;
    shareCard: string;
    reportWord: string;
    suggestMissingWord: string;
    suggestMissingCta: string;
  };
};

export const fa: Messages = {
  locale: 'fa',
  dir: 'rtl',
  brand: 'توپراق',
  brandLatin: 'Topragh',
  tagline: 'فرهنگ ترکمنی ↔ فارسی و انگلیسی',
  nav: {
    search: 'جستجو',
    browse: 'مرور',
    alphabet: 'الفبا',
    converter: 'تبدیل خط',
    phrases: 'اصطلاحات',
    loanwords: 'وام‌واژه‌ها',
    about: 'درباره',
    contribute: 'مشارکت',
    app: 'اپلیکیشن',
  },
  theme: {
    toggle: 'تغییر پوسته',
    light: 'روشن',
    dark: 'تیره',
  },
  langSwitch: {
    label: 'زبان',
    fa: 'فارسی',
    en: 'English',
  },
  home: {
    title: 'جستجو',
    description: 'معنی ترکمنی را به فارسی و انگلیسی، سریع و رایگان پیدا کنید.',
    trustLine: 'رایگان برای آموزش و پژوهش زبان ترکمنی',
    searchPlaceholder: 'ترکمنی، فارسی یا انگلیسی بنویسید…',
    searchHint: 'جستجو بلافاصله روی همهٔ مدخل‌ها انجام می‌شود.',
    loading: 'در حال آماده‌سازی فهرست…',
    empty: 'نتیجه‌ای پیدا نشد. املا را کمی تغییر دهید یا حرف دیگری را امتحان کنید.',
    draft: 'پیش‌نویس',
    both: 'FA + EN',
  },
  browse: {
    title: 'مرور واژگان',
    description: 'سرواژه‌های ترکمنی را حرف‌به‌حرف ورق بزنید.',
    placeholder: 'یک حرف را انتخاب کنید.',
    loading: 'در حال بارگذاری…',
    empty: 'برای این حرف مدخلی نیست.',
  },
  entry: {
    draftNote: 'پیشنهاد اصلاح معنی',
    senses: 'معانی',
    back: 'خانه',
  },
  about: {
    title: 'درباره توپراق',
    description:
      'توپراق فرهنگ لغت ترکمنی به فارسی و انگلیسی است؛ سریع، شفاف و رایگان برای آموزش.',
    lead: 'توپراق جایی است برای پیدا کردن معنی واژه‌های ترکمنی — با فارسی و انگلیسی، بدون پیچیدگی.',
    sections: [
      {
        heading: 'توپراق چیست؟',
        body: 'یک فرهنگ آنلاین برای جستجو و مرور الفبایی. ترکمنی، فارسی یا انگلیسی بنویسید و سرواژهٔ ترکمنی را با معنی‌هایش ببینید.',
      },
      {
        heading: 'منبع داده‌ها',
        body: 'پایهٔ واژگان از فرهنگ ترکمنی–انگلیسی Peace Corps (۱۹۹۶–۱۹۹۹) است و برای آموزش آزاد در دسترس قرار گرفته است.',
      },
      {
        heading: 'دربارهٔ بازبینی علمی و ترجمه‌های فارسی',
        body: 'همهٔ مدخل‌های توپراق پس از پاک‌سازی خطاهای استخراج و OCR، از نظر املای رسمی ۳۰ حرفی ترکمنی، نقش دستوری (اسم، فعل، صفت، عدد، پسین‌واژه و...)، حوزهٔ کاربرد و دقت ترجمهٔ فارسی و انگلیسی بازبینی علمی می‌شوند. در صورت مشاهدهٔ هر گونه ابهام یا پیشنهاد دقیق‌تر، از طریق صفحهٔ مشارکت به ما اطلاع دهید.',
      },
      {
        heading: 'نگهداری',
        body: 'توپراق را شرکت Aytronic می‌سازد و نگه می‌دارد. اگر واژه‌ای بهتر می‌دانید یا غلطی دیدید، از صفحهٔ مشارکت با ما در میان بگذارید.',
      },
    ],
    contributeLink: 'رفتن به صفحهٔ مشارکت',
    license: 'استفادهٔ آموزشی آزاد است. فروش تجاری بدون اجازهٔ نویسندگان اصلی مجاز نیست.',
  },
  contribute: {
    title: 'مشارکت',
    description: 'با اصلاح ترجمه‌ها و پیشنهاد مدخل تازه، توپراق را دقیق‌تر کنید.',
    lead: 'اگر واژه‌ای را بهتر می‌شناسید، کمک شما اینجا معنا دارد — کوتاه، مشخص، و بدون دردسر.',
    ways: [
      {
        title: 'غلط املایی یا تایپی',
        body: 'املای سرواژه، معنی انگلیسی یا فارسی را اشتباه دیدید؟ همان را بفرستید.',
      },
      {
        title: 'ترجمهٔ بهتر فارسی',
        body: 'معنی پیش‌نویس را دقیق‌تر یا طبیعی‌تر می‌دانید؟ پیشنهادتان را بنویسید.',
      },
      {
        title: 'مدخل تازه',
        body: 'واژه‌ای دارید که در فهرست نیست؟ سرواژه، معنی انگلیسی و در صورت امکان فارسی را بفرستید.',
      },
    ],
    cta: 'گزارش در گیت‌هاب',
    ctaNote: 'پیام کوتاه کافی است: واژه، مشکل، و پیشنهادتان.',
  },
  footer: {
    developedBy: 'ساخته‌شده توسط',
    aytronic: 'Aytronic',
    blurb: 'فرهنگ لغت رایگان ترکمنی ↔ فارسی و انگلیسی همراه با مبدل خط، راهنمای الفبا و ابزارهای آموزش زبان ترکمنی.',
    explore: 'بخش‌های فرهنگ',
    guides: 'راهنما و مشارکت',
  },
  ui: {
    skipToContent: 'پرش به محتوای اصلی',
    menuOpen: 'باز کردن منو',
    menuClose: 'بستن منو',
    quickSearchTrigger: 'جستجو',
    quickSearchPlaceholder: 'واژه ترکمنی، فارسی یا انگلیسی…',
    quickSearchRecent: 'جستجوهای اخیر',
    quickSearchClearRecent: 'پاک کردن',
    quickSearchClose: 'بستن',
    quickSearchNoResults: 'واژه‌ای با این عبارت پیدا نشد.',
    notebookTitle: 'دفترچه واژگان من',
    notebookEmpty: 'هنوز واژه‌ای ذخیره نکرده‌اید.',
    notebookEmptyHint: 'روی دکمه «ذخیره» در هر مدخل یا نتیجهٔ جستجو بزنید تا اینجا جمع شوند.',
    notebookSave: 'ذخیره',
    notebookSaved: 'ذخیره شد',
    notebookRemove: 'حذف',
    notebookCopyAll: 'کپی همه واژه‌ها',
    notebookCopiedAll: 'فهرست کپی شد',
    discoveryEyebrow: 'واژه امروز',
    discoveryShuffle: 'واژه تصادفی',
    discoveryOpenEntry: 'مشاهده مدخل کامل',
    discoveryCopy: 'کپی',
    filterAll: 'همه',
    filterReviewed: 'بازبینی‌شده',
    filterStartsWith: 'شروع با عبارت',
    keyboardLabel: 'درج سریع حروف خاص ترکمنی',
    verified: 'بازبینی‌شده',
    resultsCount: 'نتیجه',
    retry: 'تلاش دوباره',
    tryConverter: 'باز کردن مبدل خط',
    clearSearch: 'پاک کردن جستجو',
    recentSearches: 'جستجوهای اخیر',
    starterQueries: 'پیشنهاد برای شروع',
    copied: 'کپی شد',
    shareCard: 'اشتراک‌گذاری',
    reportWord: 'گزارش / اصلاح',
    suggestMissingWord: 'این واژه در توپراق نیست؟ پیشنهادش دهید',
    suggestMissingCta: 'پیشنهاد افزودن واژه',
  },
};
