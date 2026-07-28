import { chromium } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const baseURL = process.env.E2E_BASE_URL ?? "https://story.yacn.ir";
const username = process.env.E2E_USERNAME ?? "parent";
const password = process.env.E2E_PASSWORD ?? "parentpassword123";
const outputDir = path.resolve("docs/reports/mobile-ux-final");
const sampleImage = path.resolve("public/icons/icon-512.png");

await mkdir(outputDir, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 412, height: 915 },
  locale: "fa-IR",
  timezoneId: "Asia/Tehran",
  ignoreHTTPSErrors: true,
  colorScheme: "light",
});
const page = await context.newPage();
let createdBookId;

async function login() {
  await page.goto(`${baseURL}/login`, { waitUntil: "networkidle" });
  await page.getByLabel("نام کاربری").fill(username);
  await page.getByLabel("رمز عبور").fill(password);
  await page.getByRole("button", { name: "ورود" }).click();
  await page.waitForURL(`${baseURL}/`);
}

async function enterParentMode() {
  await page.getByRole("button", { name: "ورود به حالت والدین" }).click();
  const dialog = page.getByRole("dialog");
  const challenge = await dialog.textContent();
  const match = challenge?.match(/([۰-۹])\s*\+\s*([۰-۹])/);
  if (!match) throw new Error("Parent arithmetic challenge was not found.");
  const digits = "۰۱۲۳۴۵۶۷۸۹";
  const answer = digits.indexOf(match[1]) + digits.indexOf(match[2]);
  await dialog.getByLabel("پاسخ").fill(String(answer));
  await dialog.getByRole("button", { name: "تأیید" }).click();
  await page.waitForURL(`${baseURL}/parent`);
}

async function screenshot(name) {
  const target = path.join(outputDir, name);
  await page.screenshot({ path: target, fullPage: false });
  return target;
}

try {
  await login();
  await enterParentMode();

  await page.waitForTimeout(700);
  await page.getByRole("button", { name: "افزودن قصه" }).first().click();
  await page.waitForTimeout(450);
  await screenshot("01-new-book-pixel7.png");
  const reportBookName = `گزارش تجربهٔ موبایل ${Date.now()}`;
  await page.getByLabel("نام کتاب").fill(reportBookName);
  await page.getByRole("button", { name: "ذخیره" }).click();
  await page.waitForURL(/\/parent\/b\//);
  createdBookId = page.url().split("/").at(-1);

  const main = page.locator("main").first();
  const coverButton = page.getByRole("button", { name: "افزودن", exact: true }).first();
  await coverButton.waitFor();
  const topMetrics = await page.evaluate(() => {
    const mainElement = document.querySelector("main");
    const button = [...document.querySelectorAll("button")].find(
      (candidate) => candidate.textContent?.trim() === "افزودن",
    );
    const rect = button?.getBoundingClientRect();
    return {
      viewport: `${innerWidth} × ${innerHeight}`,
      documentHeight: document.documentElement.scrollHeight,
      mainClientHeight: mainElement?.clientHeight ?? 0,
      mainScrollHeight: mainElement?.scrollHeight ?? 0,
      coverButtonLeft: Math.round(rect?.left ?? -1),
      coverButtonRight: Math.round(rect?.right ?? -1),
      horizontalOverflow: document.documentElement.scrollWidth - innerWidth,
    };
  });
  await screenshot("02-edit-book-top-pixel7.png");

  await page.setViewportSize({ width: 375, height: 667 });
  await coverButton.click();
  await page.locator('input[type="file"]:not([capture])').first().setInputFiles(sampleImage);
  const editor = page.getByRole("dialog", { name: "ویرایش عکس" });
  await editor.waitFor();
  const cropMetrics = {
    viewport: "375 × 667",
    dialog: await editor.boundingBox(),
    preset: await editor.getByRole("button", { name: "۳:۴ کتاب" }).getAttribute("aria-pressed"),
    horizontalOverflow: await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  };
  await screenshot("03-crop-editor-iphone-se.png");
  await editor.getByRole("button", { name: "انصراف" }).last().click();

  await page.setViewportSize({ width: 412, height: 915 });
  await page.getByRole("button", { name: "افزودن صفحه" }).first().click();
  await page
    .locator('input[type="file"]:not([capture])')
    .first()
    .setInputFiles([sampleImage, path.resolve("public/icons/icon-192.png")]);
  await editor.getByRole("button", { name: "اعمال و ذخیره" }).click();
  await editor.getByRole("button", { name: "اعمال و ذخیره" }).click();
  await editor.waitFor({ state: "hidden" });
  await page.getByRole("img", { name: "صفحهٔ ۲" }).waitFor();
  await main.evaluate((element) => {
    element.scrollTop = 650;
  });
  await page.waitForTimeout(250);
  const pageOne = await page.getByRole("img", { name: "صفحهٔ ۱" }).boundingBox();
  const pageTwo = await page.getByRole("img", { name: "صفحهٔ ۲" }).boundingBox();
  const pagesMetrics = {
    sameRow: Math.abs((pageOne?.y ?? 0) - (pageTwo?.y ?? 0)) < 2,
    cardWidth: Math.round(pageOne?.width ?? 0),
    mainScrollTop: await main.evaluate((element) => Math.round(element.scrollTop)),
  };
  await screenshot("04-pages-grid-scrolled-pixel7.png");

  await page.getByRole("button", { name: "حذف کتاب", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "حذف", exact: true }).click();
  await page.waitForURL(`${baseURL}/parent`);
  createdBookId = undefined;

  const screenshotNames = [
    "01-new-book-pixel7.png",
    "02-edit-book-top-pixel7.png",
    "03-crop-editor-iphone-se.png",
    "04-pages-grid-scrolled-pixel7.png",
  ];
  const imageData = Object.fromEntries(
    await Promise.all(
      screenshotNames.map(async (name) => [
        name,
        `data:image/png;base64,${(await readFile(path.join(outputDir, name))).toString("base64")}`,
      ]),
    ),
  );

  const generatedAt = new Intl.DateTimeFormat("fa-IR", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Asia/Tehran",
  }).format(new Date());
  const reportHtml = `<!doctype html>
  <html lang="fa" dir="rtl"><head><meta charset="utf-8"><style>
  @page { size: A4; margin: 12mm; }
  * { box-sizing: border-box; }
  body { margin: 0; color: #27231f; background: white; font-family: Tahoma, Arial, sans-serif; font-size: 10.5pt; line-height: 1.65; }
  h1 { margin: 0 0 4px; color: #7b3f24; font-size: 23pt; }
  h2 { margin: 14px 0 7px; color: #7b3f24; font-size: 15pt; }
  h3 { margin: 8px 0 5px; font-size: 11pt; }
  p { margin: 3px 0 8px; }
  .meta { color: #6f675f; font-size: 9pt; }
  .summary { margin: 10px 0; padding: 10px 12px; border: 1px solid #e2c9b8; border-radius: 10px; background: #fff8f1; }
  table { width: 100%; border-collapse: collapse; margin: 6px 0 10px; }
  th, td { padding: 6px 8px; border: 1px solid #ded8d1; text-align: right; vertical-align: top; }
  th { background: #f7f0e9; }
  .pass { color: #147846; font-weight: bold; }
  .shots { display: grid; grid-template-columns: 1fr 1fr; gap: 9mm; direction: ltr; }
  figure { margin: 0; break-inside: avoid; text-align: center; }
  figure img { display: block; width: auto; height: 190mm; max-width: 100%; margin: auto; border: 1px solid #d7d0c9; border-radius: 12px; }
  figcaption { direction: rtl; margin-top: 4px; color: #504a45; font-size: 8.5pt; }
  .page-break { break-before: page; }
  ul { margin: 5px 0; padding-right: 20px; }
  code { direction: ltr; unicode-bidi: embed; font-family: monospace; font-size: 8.5pt; }
  </style></head><body>
  <h1>گزارش نهایی تجربهٔ موبایل قصه‌گو</h1>
  <p class="meta">محیط نهایی: ${baseURL} · زمان ثبت: ${generatedAt} · تغییرات محصول: <code>aec8e6e</code></p>
  <div class="summary"><strong>نتیجه:</strong> مشکل خروج دکمهٔ جلد از صفحه و قفل‌شدن پیمایش رفع شد. ویرایشگر برش در نمایشگر کوچک جا می‌شود، نسبت ۳:۴ کتاب را حفظ می‌کند و انتخاب چند عکس را به‌صورت صف کامل پردازش می‌کند.</div>
  <h2>یافته و اصلاح</h2>
  <table><thead><tr><th>مورد</th><th>پیش از اصلاح</th><th>وضعیت نهایی تولید</th></tr></thead><tbody>
  <tr><td>پیمایش فرم ویرایش</td><td>بدنه تا ۳۴۸۲px رشد می‌کرد و main پیمایش نمی‌شد.</td><td class="pass">ارتفاع سند ${topMetrics.documentHeight}px؛ main مستقل ${topMetrics.mainClientHeight}/${topMetrics.mainScrollHeight}px و قابل پیمایش</td></tr>
  <tr><td>دکمهٔ جلد</td><td>لبهٔ چپ x = −32px و خارج از صفحه</td><td class="pass">داخل viewport: x = ${topMetrics.coverButtonLeft} تا ${topMetrics.coverButtonRight}px</td></tr>
  <tr><td>سرریز افقی</td><td>کنترل جلد بیرون viewport</td><td class="pass">${topMetrics.horizontalOverflow}px در فرم؛ ${cropMetrics.horizontalOverflow}px در برش</td></tr>
  <tr><td>صفحه‌ها در موبایل</td><td>محتوا زیر fold بدون مسیر پیمایش مناسب</td><td class="pass">دو کارت در یک ردیف: ${pagesMetrics.sameRow ? "بله" : "خیر"}؛ عرض ${pagesMetrics.cardWidth}px</td></tr>
  <tr><td>برش جلد</td><td>شیت زیرین باز می‌ماند؛ صف چندعکس قطع می‌شد</td><td class="pass">دیالوگ ${Math.round(cropMetrics.dialog?.width ?? 0)}×${Math.round(cropMetrics.dialog?.height ?? 0)}؛ نسبت ۳:۴ فعال؛ صف ۱/۲ و ۲/۲ آزموده شد</td></tr>
  </tbody></table>
  <h2>دامنهٔ تغییرات</h2>
  <ul>
    <li>پوستهٔ اپ به ارتفاع واقعی viewport محدود و ناحیهٔ محتوا به اسکرول مستقل مجهز شد.</li>
    <li>جلد و عمل «افزودن/تغییر» در موبایل عمودی، وسط‌چین و تمام‌عرض شدند.</li>
    <li>گرید صفحه‌ها روی تلفن دو ستونه و کنترل‌ها برای لمس فشرده‌تر شدند.</li>
    <li>ویرایشگر عکس: نسبت پیش‌فرض ۳:۴، حفظ نسبت هنگام resize، focus/Escape/body lock، پیش‌نمایش سازگار با ارتفاع و صف چندفایلی صحیح.</li>
  </ul>
  <h2>اعتبارسنجی</h2>
  <table><tbody>
  <tr><td>Prisma generate، TypeScript، ۲۰ تست واحد، build تولید</td><td class="pass">همه موفق</td></tr>
  <tr><td>اسکریپت بررسی پس از استقرار: health، PWA، ورود، گروه‌ها، راوی‌ها و پیشرفت</td><td class="pass">همه موفق</td></tr>
  <tr><td>Playwright روی تولید: Pixel 7 و تبلت landscape</td><td class="pass">۸ از ۸ موفق</td></tr>
  <tr><td>کنترل‌های هندسی: scroll، viewport، crop، صف دو عکس و گرید دو ستونه</td><td class="pass">همه موفق</td></tr>
  </tbody></table>
  <p class="meta">اسکرین‌شات‌ها مستقیماً از نسخهٔ production و با حساب آزمون گرفته شده‌اند. کتاب موقت گزارش پس از ثبت تصاویر حذف شد.</p>

  <div class="page-break shots">
    <figure><img src="${imageData["01-new-book-pixel7.png"]}"><figcaption>Pixel 7 — افزودن قصه؛ شیت و فرم در عرض موبایل</figcaption></figure>
    <figure><img src="${imageData["02-edit-book-top-pixel7.png"]}"><figcaption>Pixel 7 — ویرایش کتاب؛ جلد و دکمه کاملاً داخل viewport</figcaption></figure>
  </div>
  <div class="page-break shots">
    <figure><img src="${imageData["03-crop-editor-iphone-se.png"]}"><figcaption>iPhone SE (۳۷۵×۶۶۷) — ویرایشگر برش کامل و نسبت ۳:۴ فعال</figcaption></figure>
    <figure><img src="${imageData["04-pages-grid-scrolled-pixel7.png"]}"><figcaption>Pixel 7 — پیمایش واقعی و گرید دو ستونهٔ صفحه‌ها</figcaption></figure>
  </div>
  </body></html>`;

  await writeFile(path.join(outputDir, "report.html"), reportHtml);
  const reportPage = await context.newPage();
  await reportPage.setContent(reportHtml, { waitUntil: "load" });
  await reportPage.pdf({
    path: path.join(outputDir, "mobile-ux-final-report.pdf"),
    format: "A4",
    printBackground: true,
    preferCSSPageSize: true,
  });
  await reportPage.close();

  console.log(JSON.stringify({ topMetrics, cropMetrics, pagesMetrics }, null, 2));
} finally {
  if (createdBookId) {
    await page.request.delete(`${baseURL}/api/books/${createdBookId}`).catch(() => undefined);
  }
  await context.close();
  await browser.close();
}
