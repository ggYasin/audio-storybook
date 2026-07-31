/**
 * Persian UI string table — the single source of truth for user-facing text, mirroring the
 * glossary in docs/design.md §7. Structured as a flat object so future locales can be added by
 * swapping this map (requirements.md §6: build so more languages could be added later).
 *
 * RULE: no component hardcodes a Persian literal that a concept here already covers.
 */
export const t = {
  appTitle: "قصه‌ها",

  // Modes
  childMode: "حالت کودک",
  parentMode: "حالت والدین",
  enterParentMode: "ورود به حالت والدین",

  // Core entities
  group: "گروه",
  book: "کتاب",
  reading: "خوانش",
  reader: "راوی",
  readers: "راوی‌ها",

  // Generic actions
  add: "افزودن",
  addGroup: "افزودن گروه",
  addBook: "افزودن کتاب",
  addReading: "افزودن خوانش",
  addReader: "افزودن راوی",
  edit: "ویرایش",
  delete: "حذف",
  cancel: "انصراف",
  change: "تغییر",
  save: "ذخیره",
  confirm: "تأیید",
  back: "بازگشت",
  retry: "تلاش دوباره",

  // Fields
  name: "نام",
  bookName: "نام کتاب",
  groupName: "نام گروه",
  readerName: "نام راوی",
  description: "توضیحات",
  coverPhoto: "عکس جلد",
  pages: "صفحه‌ها",
  changePhoto: "تغییر عکس",

  // Photo sheet (C1)
  takePhoto: "گرفتن عکس",
  chooseFromGallery: "انتخاب از گالری",
  editPhoto: "ویرایش عکس",
  rotate: "چرخش",
  rotateClockwise: "چرخش به راست",
  rotateCounterClockwise: "چرخش به چپ",
  resetEdit: "بازنشانی",
  aspectFree: "آزاد",
  aspectSquare: "۱:۱ مربع",
  aspectBook: "۳:۴ کتاب",
  applyEdit: "اعمال و ذخیره",
  detectPage: "تشخیص خودکار",
  wholePhoto: "کل عکس",
  previewResult: "پیش‌نمایش",
  editCorners: "ویرایش گوشه‌ها",
  detectingPage: "در حال تشخیص صفحه…",
  pageDetected: "صفحه پیدا شد — در صورت نیاز گوشه‌ها را جابه‌جا کنید",
  pageNotDetected: "صفحه پیدا نشد — گوشه‌ها را روی صفحه بگذارید",
  cornersAdjusted: "گوشه‌ها دستی تنظیم شدند",
  cornerHint: "گوشه یا لبه را بکشید؛ ذره‌بین نقطهٔ زیر انگشت را نشان می‌دهد.",
  previewHint: "نتیجهٔ نهایی پس از صاف‌شدن کجی.",

  // Dashboard / management
  groups: "گروه‌ها",
  manageBooks: "مدیریت کتاب‌ها",
  settings: "تنظیمات",
  exit: "خروج",
  signOut: "خروج از حساب",
  noReadingLabel: "بدون خوانش",
  dragToReorder: "کشیدن برای جابه‌جایی",

  // Reader picker (A3) / playback
  whoReads: "این قصه را کی بخواند؟",
  withVoiceOf: (name: string) => `با صدای ${name}`,

  // Player (A4)
  page: "صفحه",
  of: "از",
  pageLabel: (n: string) => `صفحهٔ ${n}`,
  pageXofY: (current: string, total: string) => `صفحهٔ ${current} از ${total}`,
  swipeToTurn: "برای ورق زدن بکشید",
  theEnd: "پایان",
  readAgain: "دوباره بخوان",
  otherBooks: "کتاب‌های دیگر",

  // Add-reading flow (B5)
  stepChooseReader: "انتخاب راوی",
  stepAudioSource: "منبع صدا",
  stepRecord: "ضبط + برچسب زنده",
  stepTrim: "برش و بهبود",
  stepTimestamps: "زمان صفحه‌ها",
  step: (n: string) => `گام ${n}`,
  newReader: "راوی جدید",
  audioSource: "منبع صدا",
  recordNewAudio: "ضبط صدای جدید",
  chooseAudioFile: "انتخاب فایل صوتی",
  nextPage: "صفحهٔ بعد",
  liveTag: "برچسب زنده",
  // Covers the whole screen: trimming start/end, plus loudness and noise enhancement.
  trimAudio: "برش و بهبود صدا",
  preview: "پیش‌نمایش",
  start: "شروع",
  end: "پایان",
  setTimeForPage: "ثبت زمان این صفحه",
  pageTimes: "زمان صفحه‌ها",
  currentPage: "فعلی",
  recording: "در حال ضبط",
  pause: "مکث",
  resume: "ادامه",
  stop: "توقف",

  // Settings (B8)
  account: "حساب کاربری",
  changePassword: "تغییر رمز عبور",
  currentPassword: "رمز عبور فعلی",
  newPassword: "رمز عبور جدید",
  confirmNewPassword: "تکرار رمز عبور جدید",
  passwordChanged: "رمز عبور با موفقیت تغییر کرد.",
  passwordHint: "برای امنیت بیشتر، از دست‌کم ۱۲ نویسه استفاده کنید.",
  versionLabel: "نسخه",
  changeLog: "تغییرات برنامه",

  // Auth
  signIn: "ورود",
  username: "نام کاربری",
  password: "رمز عبور",
  signInTitle: "ورود به قصه‌ها",
  signInError: "نام کاربری یا رمز عبور نادرست است.",
  signInPrompt: "برای ادامه وارد شوید.",

  // Parent gate (B0)
  gateWrong: "پاسخ درست نیست، دوباره امتحان کن.",
  gateEquals: "=",
  gateQuestionMark: "؟",
  answer: "پاسخ",

  // Empty states (C3)
  emptyNoBooks: "هنوز کتابی نیست",
  emptyNoBooksHint: "از حالت والدین (⚙) اولین کتاب را بسازید.",
  emptyNoGroups: "هنوز گروهی نیست",
  emptyNoGroupsHint: "اولین گروه را بسازید تا کتاب‌ها را در آن بچینید.",
  emptyNoReadings: "هنوز خوانشی نیست",
  emptyNoReadingsHint: "یک خوانش اضافه کنید تا کودک بتواند گوش دهد.",
  emptyNoReaders: "هنوز راوی‌ای نیست",
  emptyNoReadersHint: "یک راوی بسازید (مثلاً بابا یا مامان).",

  // Confirm dialogs (C2)
  deleteGroupTitle: "حذف گروه؟",
  deleteBookTitle: "حذف کتاب؟",
  deleteReadingTitle: "حذف خوانش؟",
  deleteReaderTitle: "حذف راوی؟",
  deleteForever: "برای همیشه حذف می‌شود.",
  readerHasReadings: "این راوی خوانش‌های ثبت‌شده دارد و قابل حذف نیست.",

  // Loading / errors
  loading: "در حال بارگذاری…",
  genericError: "خطایی رخ داد. دوباره تلاش کنید.",
  errorTitle: "مشکلی پیش آمد",
  errorHint: "متأسفانه خطایی در اجرای برنامه رخ داد.",
  pageNotFound: "صفحه پیدا نشد",
  pageNotFoundHint: "صفحه‌ای که به دنبال آن بودید وجود ندارد یا منتقل شده است.",
  saved: "ذخیره شد",

  // Sub-lines
  readingsAndPages: (readings: string, pages: string) => `${readings} · ${pages}`,
  durationAndPages: (duration: string, pages: string) => `${duration} · ${pages}`,

  // PWA / Install
  installApp: "نصب قصه‌ها",
  installHint: "برای دسترسی سریع‌تر و استفادهٔ آفلاین، قصه‌ها را روی صفحهٔ اصلی نصب کنید.",
  installLater: "بعداً",
  installIOSHint: "برای نصب، از منوی پایین مرورگر (اشتراک‌گذاری ⎋) گزینهٔ «Add to Home Screen» را انتخاب کنید.",

  // Offline / Downloads
  offlineReady: "آمادهٔ استفادهٔ آفلاین",
  downloadForOffline: "دانلود برای آفلاین",
  downloading: "در حال دانلود…",
  downloaded: "دانلود شده",
  removeDownload: "حذف دانلود",
  storageUsed: "فضای استفاده‌شده",
  storageAvailable: "فضای موجود",
  manageDownloads: "مدیریت دانلودها",
  offlineAvailable: "آفلاین در دسترس",
  downloadBook: "دانلود کتاب",
  downloadReading: "دانلود خوانش",
  confirmRemoveDownload: "دانلود این کتاب حذف شود؟",
  confirmRemoveAllDownloads: "همهٔ دانلودها حذف شوند؟",
  deleteAll: "حذف همه",
  noConnection: "اتصال به اینترنت وجود ندارد. محتوای دانلودشده در دسترس است.",
  emptyNoDownloads: "هنوز هیچ کتابی دانلود نشده است.",
  emptyNoDownloadsHint: "در صفحهٔ انتخاب راوی می‌توانید هر قصه را برای استفادهٔ آفلاین دانلود کنید.",
} as const;
