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
  await expect(page.getByText("حالت والدین", { exact: true })).toBeVisible();
}

test.describe.serial("deployed storybook", () => {
  test("protects APIs/media and authenticates through the HTTPS proxy", async ({ page }) => {
    const health = await page.request.get("/api/health");
    expect(health.status()).toBe(200);
    await expect(health.json()).resolves.toEqual({ status: "آماده" });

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
    await expect(page.getByText("نام کاربری یا رمز عبور درست نیست.")).toBeVisible();

    await page.getByLabel("رمز عبور").fill(password);
    await page.getByRole("button", { name: "ورود" }).click();
    await expect(page).toHaveURL(/\/$/);

    const cookies = await page.context().cookies();
    const session = cookies.find((cookie) => cookie.name === "sb_session");
    expect(session?.httpOnly).toBe(true);
    expect(session?.secure).toBe(true);
  });

  test("browses the seeded child reading and opens synchronized playback", async ({ page }) => {
    await login(page);
    await page.getByRole("button", { name: /قصه‌های حیوانات/ }).click();
    await expect(page.getByText("خرگوش کوچولو", { exact: true })).toBeVisible();
    await page.getByText("خرگوش کوچولو", { exact: true }).click();
    await page.getByText("با صدای بابا", { exact: true }).click();
    await expect(page.getByText("۱ / ۶", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "سرعت پخش" })).toBeVisible();
  });

  test("creates, edits, and deletes a book through the Persian parent UI", async ({ page }) => {
    await login(page);
    await enterParentMode(page);

    const stamp = Date.now();
    const groupName = `گروه آزمون ${stamp}`;
    const bookName = `کتاب آزمون ${stamp}`;

    await page.getByRole("button", { name: "افزودن گروه" }).click();
    await page.getByLabel("نام گروه").fill(groupName);
    await page.getByRole("button", { name: "ذخیره" }).click();
    await expect(page.getByText(groupName, { exact: true })).toBeVisible();

    await page.getByText(groupName, { exact: true }).click();
    await page.getByRole("button", { name: "افزودن کتاب" }).click();
    await page.getByLabel("نام کتاب").fill(bookName);
    await page.getByRole("button", { name: "ذخیره" }).click();
    await expect(page).toHaveURL(/\/parent\/b\//);

    await page.getByLabel("توضیحات").fill("توضیح آزمون خودکار");
    await page.getByRole("button", { name: "ذخیره" }).first().click();
    await expect(page.getByText("ذخیره شد", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "حذف", exact: true }).click();
    const bookDialog = page.getByRole("dialog");
    await expect(bookDialog.getByText("حذف کتاب؟", { exact: true })).toBeVisible();
    await expect(bookDialog).toContainText(bookName);
    await bookDialog.getByRole("button", { name: "حذف", exact: true }).click();
    await expect(page).toHaveURL(/\/parent\/g\//);
    await expect(page.getByText(bookName, { exact: true })).toHaveCount(0);

    await page.goto("/parent");
    const groupRow = page.locator("div").filter({ hasText: groupName }).filter({ has: page.getByRole("button", { name: "حذف" }) }).first();
    await groupRow.getByRole("button", { name: "حذف" }).click();
    const groupDialog = page.getByRole("dialog");
    await expect(groupDialog).toContainText(groupName);
    await groupDialog.getByRole("button", { name: "حذف", exact: true }).click();
    await expect(page.getByText(groupName, { exact: true })).toHaveCount(0);
  });

  test("logs out from settings", async ({ page }) => {
    await login(page);
    await page.goto("/parent/settings");
    await page.getByText("خروج از حساب", { exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "خروج از حساب" }).click();
    await expect(page).toHaveURL(/\/login$/);
  });
});
