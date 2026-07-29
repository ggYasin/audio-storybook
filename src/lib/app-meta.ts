export type AppChange = {
  version: string;
  date: string;
  title: string;
  changes: readonly string[];
};

/**
 * Human-facing release metadata. Keep this version aligned with package.json and prepend a
 * changelog entry before every commit; AGENTS.md documents the repository commit contract.
 */
export const APP_VERSION = "1.2.0";

export const APP_CHANGELOG: readonly AppChange[] = [
  {
    version: "1.2.0",
    date: "۱۴۰۵/۰۵/۰۷",
    title: "اسکن بهتر صفحه و صدای خواناتر",
    changes: [
      "تشخیص خودکار صفحه، تنظیم چهار گوشه و صاف‌کردن کجی در همان ویرایشگر عکس",
      "امکان تقویت بلندی و کاهش نویز برای خوانش‌های ذخیره‌شده",
      "نمایش تاریخچهٔ تغییرات بدون نشان نسخهٔ مزاحم در صفحه‌های والدین",
    ],
  },
  {
    version: "1.1.0",
    date: "۱۴۰۵/۰۵/۰۷",
    title: "خواندن بهتر در موبایل",
    changes: [
      "نمای افقی کودک با چرخش دستی و نمایش دو صفحهٔ کنار هم",
      "نوار زمان راست‌به‌چپ و تقویت دائمی صدای ضبط‌شده یا واردشده",
      "نمایش نسخهٔ برنامه و تاریخچهٔ کوتاه تغییرات برای والدین",
    ],
  },
  {
    version: "1.0.0",
    date: "۱۴۰۵/۰۵/۰۶",
    title: "نسخهٔ پایه",
    changes: [
      "کتابخانهٔ کودک و مدیریت کتاب، صفحه، راوی و خوانش",
      "نصب‌پذیری برنامه و نگهداری پیشرفت خواندن",
    ],
  },
];
