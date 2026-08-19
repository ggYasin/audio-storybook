import { expect, test, type Page } from "@playwright/test";

const username = process.env.E2E_USERNAME ?? "parent";
const password = process.env.E2E_PASSWORD ?? "changeme";

const faToEn = (value: string) =>
  value.replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)));

const enToFa = (value: number) =>
  String(value).replace(/[0-9]/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);

type BrowserResponse = { status: number; body: number[] };

// Playwright's APIRequestContext intentionally does not send a Secure browser
// cookie to an HTTP localhost URL. Run authenticated API assertions in the page
// instead, matching the browser session used by the product.
async function authenticatedRequest(
  page: Page,
  path: string,
  init?: { method?: string; data?: unknown },
): Promise<BrowserResponse> {
  return page.evaluate(async ({ path, init }) => {
    const response = await fetch(path, {
      method: init?.method,
      headers: init?.data === undefined ? undefined : { "content-type": "application/json" },
      body: init?.data === undefined ? undefined : JSON.stringify(init.data),
    });
    return { status: response.status, body: [...new Uint8Array(await response.arrayBuffer())] };
  }, { path, init });
}

function responseJson<T>(response: BrowserResponse): T {
  return JSON.parse(Buffer.from(response.body).toString("utf8")) as T;
}

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("نام کاربری").fill(username);
  await page.getByLabel("رمز عبور").fill(password);
  await page.getByRole("button", { name: "ورود" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { name: "نمای کلی سامانه" })).toBeVisible();
  // Platform administrators never receive implicit access to a family's content.
  // The legacy seeded owner is entered through the same short-lived, audited flow
  // the production support console exposes.
  const impersonationStatus = await page.evaluate(async () => {
    const response = await fetch("/api/admin/impersonation", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tenantId: "tenant_legacy", userId: "user_legacy_owner" }),
    });
    return response.status;
  });
  expect(impersonationStatus).toBe(200);
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "قصه‌ها" })).toBeVisible();
}

async function enterParentMode(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "ورود به حالت والدین" }).click();
  const dialog = page.getByRole("dialog");
  const text = await dialog.textContent();
  const match = text?.match(/([۰-۹])\s*\+\s*([۰-۹])/);
  expect(match, "parent arithmetic challenge should be visible").toBeTruthy();
  const answer = Number(faToEn(match![1])) + Number(faToEn(match![2]));
  await dialog.getByLabel("پاسخ").fill(String(answer));
  await dialog.getByRole("button", { name: "تأیید" }).click();
  await expect(page).toHaveURL(/\/parent$/);
  await expect(page.getByRole("heading", { name: "کتابخانهٔ قصه‌ها" })).toBeVisible();
}

function quietWavFixture() {
  const sampleRate = 16_000;
  const frameCount = sampleRate;
  const buffer = Buffer.alloc(44 + frameCount * 2);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + frameCount * 2, 4);
  buffer.write("WAVEfmt ", 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(frameCount * 2, 40);
  for (let index = 0; index < frameCount; index++) {
    const sample = Math.sin((index / sampleRate) * Math.PI * 2 * 220) * 0.01;
    buffer.writeInt16LE(Math.round(sample * 0x7fff), 44 + index * 2);
  }
  return buffer;
}

test.describe.serial("deployed storybook", () => {
  test("protects APIs/media and authenticates through the HTTPS proxy", async ({ page }) => {
    const health = await page.request.get("/api/health");
    expect(health.status()).toBe(200);
    await expect(health.json()).resolves.toEqual({ status: "آماده" });

    const manifestResponse = await page.request.get("/manifest.webmanifest");
    expect(manifestResponse.status()).toBe(200);
    const manifest = (await manifestResponse.json()) as {
      display: string;
      start_url: string;
      orientation: string;
      icons: Array<{ src: string; sizes: string; purpose?: string }>;
    };
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBe("/?source=pwa");
    expect(manifest.orientation).toBe("any");
    expect(manifest.icons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ src: "/icons/icon-192.png", sizes: "192x192" }),
        expect.objectContaining({ src: "/icons/icon-512.png", sizes: "512x512" }),
        expect.objectContaining({ src: "/icons/icon-maskable-512.png", purpose: "maskable" }),
      ]),
    );
    const installIcon = await page.request.get("/icons/icon-192.png");
    expect(installIcon.status()).toBe(200);
    expect(installIcon.headers()["content-type"]).toContain("image/png");

    const groups = await page.request.get("/api/groups");
    expect(groups.status()).toBe(401);
    expect(await groups.text()).toContain("برای دسترسی باید وارد شوید");

    const media = await page.request.get("/api/media/pages/missing.svg");
    expect(media.status()).toBe(401);
    expect(await media.text()).toContain("برای دسترسی باید وارد شوید");

    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
    await page.getByLabel("نام کاربری").fill(username);
    await page.getByLabel("رمز عبور").fill("wrong-password");
    await page.getByRole("button", { name: "ورود" }).click();
    await expect(page.getByText("نام کاربری یا رمز عبور نادرست است.")).toBeVisible();

    await page.getByLabel("رمز عبور").fill(password);
    await page.getByRole("button", { name: "ورود" }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole("heading", { name: "نمای کلی سامانه" })).toBeVisible();

    const cookies = await page.context().cookies();
    const session = cookies.find((cookie) => cookie.name === "sb_session");
    expect(session?.httpOnly).toBe(true);
    // Production sessions must stay Secure even when this isolated harness reaches
    // the server directly over localhost instead of through the HTTPS proxy.
    expect(session?.secure).toBe(true);
  });

  test("never exposes a portrait child layout when locking is unavailable", async ({ page }) => {
    await login(page);
    await page.setViewportSize({ width: 390, height: 780 });
    const gate = page.getByRole("dialog", { name: "گوشی را افقی بگیر" });
    await expect(gate).toBeVisible();
    await expect(page.getByRole("button", { name: "باز کردن نمای افقی" })).toBeVisible();

    await page.setViewportSize({ width: 780, height: 390 });
    await expect(gate).toBeHidden();
    await expect(page.getByRole("heading", { name: "قصه‌ها" })).toBeVisible();
  });

  test("locks child mode to landscape and turns an RTL book spread", async ({ page }) => {
    await login(page);

    const groupsResponse = await authenticatedRequest(page, "/api/groups");
    expect(groupsResponse.status).toBe(200);
    const groups = responseJson<Array<{
      id: string;
      name: string;
      readyBookCount: number;
    }>>(groupsResponse);
    const group = groups.find((candidate) => candidate.readyBookCount > 0);
    expect(group, "at least one child-ready story world should exist").toBeTruthy();

    const groupResponse = await authenticatedRequest(page, `/api/groups/${group!.id}`);
    expect(groupResponse.status).toBe(200);
    const groupDetail = responseJson<{
      books: Array<{
        id: string;
        name: string;
        pageCount: number;
        spreadCount: number;
        readingCount: number;
      }>;
    }>(groupResponse);
    const book = groupDetail.books.find(
      (candidate) => candidate.spreadCount > 1 && candidate.readingCount > 0,
    );
    expect(book, "at least one multi-spread playable story should exist").toBeTruthy();

    const bookResponse = await authenticatedRequest(page, `/api/books/${book!.id}`);
    const bookDetail = responseJson<{
      readings: Array<{ id: string; readerName: string }>;
      layoutRevision: number;
      spreadCount: number;
      spreads: Array<{ id: string }>;
    }>(bookResponse);
    const reading = bookDetail.readings[0];
    const resetProgress = await authenticatedRequest(page, "/api/progress", {
      method: "PUT",
      data: {
        readingId: reading.id,
        positionSec: 0,
        pageIndex: 0,
        spreadId: bookDetail.spreads[0].id,
        spreadIndex: 0,
        layoutRevision: bookDetail.layoutRevision,
        completed: false,
      },
    });
    expect(resetProgress.status).toBe(200);
    await page.evaluate(
      (readingId) => {
        localStorage.removeItem(`qeseh-progress:${readingId}`);
      },
      reading.id,
    );
    // Reset the in-memory query cache too, making mobile/tablet projects repeatable.
    await page.reload();

    await page.getByRole("button", { name: group!.name, exact: true }).click();
    await page.getByRole("button", { name: book!.name, exact: true }).click();

    if (bookDetail.readings.length === 1) {
      await expect(page).toHaveURL(
        new RegExp(`/b/${book!.id}/r/${reading.id}`),
      );
    } else {
      await page
        .getByRole("button", {
          name: `شروع قصه با صدای ${reading.readerName}`,
        })
        .click();
    }

    await expect(
      page.getByText(new RegExp(`۱\\s*/\\s*${enToFa(bookDetail.spreadCount)}`)),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "سرعت پخش" })).toBeVisible();
    const playerLayout = page.getByTestId("reader-layout");
    await expect(playerLayout).toBeVisible();
    const seekbar = page.getByRole("slider", { name: "زمان قصه" });
    await expect(seekbar).toHaveAttribute("dir", "ltr");

    const spread = page.getByTestId("page-turn-book");
    await expect(spread).toBeVisible();

    const pageBox = await spread.boundingBox();
    expect(pageBox).toBeTruthy();
    expect(pageBox!.width / pageBox!.height).toBeCloseTo(1.94, 1);
    // RTL page turning intentionally advances with a left-to-right gesture.
    await page.mouse.move(pageBox!.x + pageBox!.width * 0.18, pageBox!.y + pageBox!.height / 2);
    await page.mouse.down();
    await page.mouse.move(pageBox!.x + pageBox!.width * 0.82, pageBox!.y + pageBox!.height / 2, {
      steps: 5,
    });
    await page.mouse.up();
    await expect(
      page.getByText(new RegExp(`۲\\s*/\\s*${enToFa(bookDetail.spreadCount)}`)),
    ).toBeVisible();

    // Let the player flush its last checkpoint, then remove test residue from “continue”.
    await page.goto("/");
    await page.waitForTimeout(250);
    const completeProgress = await authenticatedRequest(page, "/api/progress", {
      method: "PUT",
      data: {
        readingId: reading.id,
        positionSec: 0,
        pageIndex: 0,
        spreadId: bookDetail.spreads[0].id,
        spreadIndex: 0,
        layoutRevision: bookDetail.layoutRevision,
        completed: true,
      },
    });
    expect(completeProgress.status).toBe(200);
  });

  test("authors, scans, aligns, narrates, previews, and publishes a story", async ({ page }) => {
    test.setTimeout(180_000);
    await login(page);
    await enterParentMode(page);
    await expect(page.getByRole("dialog", { name: "گوشی را افقی بگیر" })).toHaveCount(0);

    const stamp = Date.now();
    const bookName = `قصهٔ آزمون ${stamp}`;

    await page.getByRole("button", { name: "افزودن قصه" }).first().click();
    await page.getByLabel("نام کتاب").fill(bookName);
    await expect(page.getByRole("radio", { name: /هر صفحه جداگانه/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await page.getByRole("button", { name: "ساخت کتاب و افزودن صفحه‌ها" }).click();
    await expect(page).toHaveURL(/\/parent\/b\//);
    const createdBookId = page.url().split("/").at(-1)!;

    const editContent = page.locator("main").first();
    await expect
      .poll(() =>
        editContent.evaluate((element) => element.scrollHeight > element.clientHeight),
      )
      .toBe(true);
    await editContent.evaluate((element) => {
      element.scrollTop = 240;
    });
    await expect.poll(() => editContent.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    await editContent.evaluate((element) => {
      element.scrollTop = 0;
    });

    const coverButton = page.getByRole("button", { name: "افزودن", exact: true }).first();
    const coverButtonBox = await coverButton.boundingBox();
    expect(coverButtonBox).toBeTruthy();
    expect(coverButtonBox!.x).toBeGreaterThanOrEqual(0);
    expect(coverButtonBox!.x + coverButtonBox!.width).toBeLessThanOrEqual(
      page.viewportSize()!.width,
    );

    await page.getByLabel("توضیحات").fill("توضیح آزمون خودکار");
    await page.getByRole("button", { name: "ذخیره" }).first().click();
    await expect(page.getByRole("button", { name: "ذخیره شد" }).first()).toBeVisible();

    await coverButton.click();
    const galleryInput = page.locator('input[type="file"]:not([capture])').first();
    await galleryInput.setInputFiles("public/icons/icon-192.png");

    const photoEditor = page.getByRole("dialog", { name: "ویرایش عکس" });
    await expect(photoEditor).toBeVisible();
    await expect(
      photoEditor.getByRole("button", { name: "گوشهٔ بالا چپ صفحه" }),
    ).toBeVisible();
    await expect(
      photoEditor.getByRole("button", { name: "گوشهٔ پایین راست صفحه" }),
    ).toBeVisible();
    await expect(
      photoEditor.getByRole("button", { name: "تشخیص دوباره" }),
    ).toBeVisible();
    await expect(
      photoEditor.getByRole("button", { name: "۳:۴ کتاب" }),
    ).toHaveAttribute("aria-pressed", "true");
    const topLeftHandle = photoEditor.getByRole("button", {
      name: "گوشهٔ بالا چپ صفحه",
    });
    const editorBox = await photoEditor.boundingBox();
    const handleBox = await topLeftHandle.boundingBox();
    expect(editorBox).toBeTruthy();
    expect(handleBox).toBeTruthy();
    expect(handleBox!.width).toBeGreaterThanOrEqual(48);
    expect(handleBox!.height).toBeGreaterThanOrEqual(48);
    expect(handleBox!.x - editorBox!.x).toBeGreaterThanOrEqual(8);
    await topLeftHandle.dispatchEvent("pointerdown", {
      pointerId: 1,
      pointerType: "touch",
      isPrimary: true,
      clientX: handleBox!.x + handleBox!.width / 2,
      clientY: handleBox!.y + handleBox!.height / 2,
    });
    await topLeftHandle.dispatchEvent("pointermove", {
      pointerId: 1,
      pointerType: "touch",
      isPrimary: true,
      clientX: handleBox!.x + 24,
      clientY: handleBox!.y + 24,
    });
    await topLeftHandle.dispatchEvent("pointerup", {
      pointerId: 1,
      pointerType: "touch",
      isPrimary: true,
    });
    await photoEditor.getByRole("button", { name: "انصراف" }).last().click();

    await page.getByRole("button", { name: "اسکن و افزودن" }).first().click();
    await expect(page).toHaveURL(new RegExp(`/parent/b/${createdBookId}/capture$`));
    await expect(page.getByRole("heading", { name: "اسکن صفحه‌های کتاب" })).toBeVisible();
    await page.getByRole("button", { name: "گالری" }).click();
    const pageGalleryInput = page.locator('input[type="file"]:not([capture])');
    await pageGalleryInput.setInputFiles([
      "public/icons/icon-192.png",
      "public/icons/icon-512.png",
    ]);
    await expect(page.getByRole("button", { name: "ویرایش صفحه" }).first()).toBeEnabled({
      timeout: 45_000,
    });
    await page.getByRole("button", { name: "ویرایش صفحه" }).first().click();
    const captureEditor = page.getByRole("dialog", { name: "اصلاح صفحه" });
    await expect(captureEditor).toBeVisible();
    await expect(captureEditor.getByRole("tab", { name: "برش و زاویه" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(captureEditor.getByRole("button", { name: "تنظیم گوشهٔ بالا راست" })).toBeVisible();
    await expect(captureEditor.getByRole("button", { name: "تنظیم گوشهٔ پایین چپ" })).toBeVisible();
    await captureEditor.getByRole("tab", { name: "بهبود تصویر" }).click();
    await expect(captureEditor.getByRole("slider", { name: "شدت بهبود تصویر" })).toBeVisible();
    await expect(captureEditor.getByRole("button", { name: "نگه‌دار: قبل" })).toBeVisible();
    await captureEditor.getByRole("button", { name: "تأیید" }).click();
    await expect(captureEditor).toBeHidden({ timeout: 45_000 });

    const addToBook = page.getByRole("button", { name: "افزودن به کتاب" });
    await expect(addToBook).toBeEnabled({ timeout: 45_000 });
    await addToBook.click();
    await expect(page.getByText("همهٔ صفحه‌ها به کتاب اضافه شدند.")).toBeVisible({
      timeout: 60_000,
    });
    await page.getByRole("button", { name: "بازگشت به کتاب" }).click();
    await expect(page).toHaveURL(new RegExp(`/parent/b/${createdBookId}$`));
    await expect(page.getByRole("img", { name: "صفحهٔ راست" })).toBeVisible();
    await expect(page.getByRole("img", { name: "صفحهٔ چپ" })).toBeVisible();

    await page
      .getByRole("button", { name: "افزودن صفحهٔ خالی پیش از این صفحه" })
      .first()
      .click();
    await expect(page.getByText(/۱ صفحهٔ خالی/)).toBeVisible();

    await page.getByRole("button", { name: "پیش‌نمایش کودک" }).click();
    await expect(page).toHaveURL(new RegExp(`/parent/b/${createdBookId}/preview$`));
    await expect(page.getByTestId("page-turn-book")).toBeVisible();
    await page.getByRole("button", { name: "بازگشت" }).click();
    await expect(page).toHaveURL(new RegExp(`/parent/b/${createdBookId}$`));

    await page.goto(`/parent/b/${createdBookId}/readings/new`);
    await page.getByRole("button", { name: /مامان/ }).click();
    await page.locator('input[type="file"][accept="audio/*"]').setInputFiles({
      name: "quiet-voice.wav",
      mimeType: "audio/wav",
      buffer: quietWavFixture(),
    });
    await expect(page.getByRole("heading", { name: "بهبود بلندی خود فایل صوتی" })).toBeVisible();
    await expect(page.getByLabel("تنظیم خودکار بلندی")).toBeChecked();
    await expect(page.getByLabel("کاهش نویز پس‌زمینه")).toBeChecked();
    await page.getByLabel("تقویت دستی فایل صوتی").fill("6");
    await page.getByRole("button", { name: "ساخت پیش‌نمایش بهبودیافته" }).click();
    await expect(page.getByText(/تقویت پیش‌نمایش \+/)).toBeVisible();
    await page.getByRole("button", { name: "ذخیرهٔ خوانش" }).click();
    await expect(page.getByRole("heading", { name: "خوانش ذخیره شد" })).toBeVisible();
    await page.getByRole("button", { name: "بازگشت به قصه" }).click();
    await expect(page).toHaveURL(new RegExp(`/parent/b/${createdBookId}$`));
    await expect(page.getByText("آمادهٔ کودک")).toBeVisible();
    await page.getByRole("button", { name: "انتشار برای کودک" }).click();
    await expect(page.getByText("این کتاب در حالت کودک دیده می‌شود")).toBeVisible();

    const createdBookResponse = await authenticatedRequest(page, `/api/books/${createdBookId}`);
    expect(createdBookResponse.status).toBe(200);
    const createdBook = responseJson<{
      id: string;
      readings: Array<{ id: string; audioUrl: string }>;
    }>(createdBookResponse);
    const savedAudio = await authenticatedRequest(page, createdBook.readings[0].audioUrl);
    expect(savedAudio.status).toBe(200);
    const savedWav = Buffer.from(savedAudio.body);
    let peak = 0;
    for (let offset = 44; offset + 1 < savedWav.length; offset += 2) {
      peak = Math.max(peak, Math.abs(savedWav.readInt16LE(offset)) / 0x8000);
    }
    expect(peak).toBeGreaterThan(0.08);

    await page.goto(
      `/parent/b/${createdBookId}/readings/${createdBook.readings[0].id}/trim`,
    );
    await expect(page.getByRole("heading", { name: "برش و بهبود صدا" })).toBeVisible();
    await expect(page.getByLabel("تنظیم خودکار بلندی")).toBeChecked();
    await expect(page.getByLabel("کاهش نویز پس‌زمینه")).toBeChecked();
    await page.getByLabel("تقویت دستی فایل صوتی").fill("6");
    await page.getByRole("button", { name: "ساخت پیش‌نمایش بهبودیافته" }).click();
    await expect(page.locator("audio")).toBeVisible();
    await page.getByRole("button", { name: "ذخیره" }).click();
    await expect(page).toHaveURL(new RegExp(`/parent/b/${createdBookId}$`));

    await page.getByRole("button", { name: "حذف کتاب", exact: true }).click();
    const bookDialog = page.getByRole("alertdialog");
    await expect(bookDialog.getByText("حذف کتاب؟", { exact: true })).toBeVisible();
    await expect(bookDialog).toContainText(bookName);
    await bookDialog.getByRole("button", { name: "حذف", exact: true }).click();
    await expect(page).toHaveURL(/\/parent$/);
    await expect(page.getByText(bookName, { exact: true })).toHaveCount(0);
  });

  test("logs out from settings", async ({ page }) => {
    await login(page);
    await page.goto("/parent/settings");
    await page.getByText("خروج از حساب", { exact: true }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "خروج از حساب" }).click();
    await expect(page).toHaveURL(/\/login$/);
  });
});
