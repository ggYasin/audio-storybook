import { expect, test, type Page } from "@playwright/test";

const username = process.env.E2E_USERNAME ?? "parent";
const password = process.env.E2E_PASSWORD ?? "changeme";

const faToEn = (value: string) =>
  value.replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)));

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("نام کاربری").fill(username);
  await page.getByLabel("رمز عبور").fill(password);
  await page.getByRole("button", { name: "ورود" }).click();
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
      icons: Array<{ src: string; sizes: string; purpose?: string }>;
    };
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBe("/?source=pwa");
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
    await expect(page).toHaveURL(/\/$/);

    const cookies = await page.context().cookies();
    const session = cookies.find((cookie) => cookie.name === "sb_session");
    expect(session?.httpOnly).toBe(true);
    expect(session?.secure).toBe(true);
  });

  test("browses a ready story, opens playback, and swipes a page", async ({ page }, testInfo) => {
    await login(page);

    const groupsResponse = await page.request.get("/api/groups");
    expect(groupsResponse.status()).toBe(200);
    const groups = (await groupsResponse.json()) as Array<{
      id: string;
      name: string;
      readyBookCount: number;
    }>;
    const group = groups.find((candidate) => candidate.readyBookCount > 0);
    expect(group, "at least one child-ready story world should exist").toBeTruthy();

    const groupResponse = await page.request.get(`/api/groups/${group!.id}`);
    expect(groupResponse.status()).toBe(200);
    const groupDetail = (await groupResponse.json()) as {
      books: Array<{ id: string; name: string; pageCount: number; readingCount: number }>;
    };
    const book = groupDetail.books.find(
      (candidate) => candidate.pageCount > 1 && candidate.readingCount > 0,
    );
    expect(book, "at least one multi-page playable story should exist").toBeTruthy();

    const bookResponse = await page.request.get(`/api/books/${book!.id}`);
    const bookDetail = (await bookResponse.json()) as {
      readings: Array<{ id: string; readerName: string }>;
    };
    const reading = bookDetail.readings[0];
    const resetProgress = await page.request.put("/api/progress", {
      data: {
        readingId: reading.id,
        positionSec: 0,
        pageIndex: 0,
        completed: false,
      },
    });
    expect(resetProgress.status()).toBe(200);
    await page.evaluate(
      (readingId) => localStorage.removeItem(`qeseh-progress:${readingId}`),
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

    await expect(page.getByText(new RegExp(`۱\\s*/\\s*[۲-۹]`))).toBeVisible();
    await expect(page.getByRole("button", { name: "سرعت پخش" })).toBeVisible();

    const firstPage = page.getByRole("img", { name: "صفحهٔ ۱" });
    const pageBox = await firstPage.boundingBox();
    expect(pageBox).toBeTruthy();
    // RTL page turning intentionally advances with a left-to-right gesture.
    await page.mouse.move(pageBox!.x + pageBox!.width * 0.18, pageBox!.y + pageBox!.height / 2);
    await page.mouse.down();
    await page.mouse.move(pageBox!.x + pageBox!.width * 0.82, pageBox!.y + pageBox!.height / 2, {
      steps: 5,
    });
    await page.mouse.up();
    await expect(page.getByText(new RegExp(`۲\\s*/\\s*[۲-۹]`))).toBeVisible();

    const playerLayout = page.locator("main").first();
    const display = await playerLayout.evaluate((element) => getComputedStyle(element).display);
    expect(display).toBe(
      testInfo.project.name.includes("tablet") ? "grid" : "flex",
    );

    // Let the player flush its last checkpoint, then remove test residue from “continue”.
    await page.goto("/");
    await page.waitForTimeout(250);
    const completeProgress = await page.request.put("/api/progress", {
      data: {
        readingId: reading.id,
        positionSec: 0,
        pageIndex: 0,
        completed: true,
      },
    });
    expect(completeProgress.status()).toBe(200);
  });

  test("creates, edits, and deletes a story through the simple parent library", async ({ page }) => {
    await login(page);
    await enterParentMode(page);

    const stamp = Date.now();
    const bookName = `قصهٔ آزمون ${stamp}`;

    await page.getByRole("button", { name: "افزودن قصه" }).first().click();
    await page.getByLabel("نام کتاب").fill(bookName);
    await page.getByRole("button", { name: "ذخیره" }).click();
    await expect(page).toHaveURL(/\/parent\/b\//);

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
      photoEditor.getByRole("button", { name: "۳:۴ کتاب" }),
    ).toHaveAttribute("aria-pressed", "true");
    const topLeftHandle = photoEditor.getByRole("button", {
      name: "تغییر اندازه از گوشهٔ بالا چپ",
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

    await page.getByRole("button", { name: "افزودن صفحه" }).first().click();
    const pageGalleryInput = page.locator('input[type="file"]:not([capture])').first();
    await pageGalleryInput.setInputFiles([
      "public/icons/icon-192.png",
      "public/icons/icon-512.png",
    ]);
    await expect(photoEditor).toContainText("(۱ / ۲)");
    await photoEditor.getByRole("button", { name: "اعمال و ذخیره" }).click();
    await expect(photoEditor).toContainText("(۲ / ۲)");
    await photoEditor.getByRole("button", { name: "اعمال و ذخیره" }).click();
    await expect(photoEditor).toBeHidden();
    await expect(page.getByRole("img", { name: "صفحهٔ ۱" })).toBeVisible();
    await expect(page.getByRole("img", { name: "صفحهٔ ۲" })).toBeVisible();

    const firstPageBox = await page.getByRole("img", { name: "صفحهٔ ۱" }).boundingBox();
    const secondPageBox = await page.getByRole("img", { name: "صفحهٔ ۲" }).boundingBox();
    expect(firstPageBox).toBeTruthy();
    expect(secondPageBox).toBeTruthy();
    expect(Math.abs(firstPageBox!.y - secondPageBox!.y)).toBeLessThan(2);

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
