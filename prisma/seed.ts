import { Prisma, PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { promises as fs } from "node:fs";
import path from "node:path";
import process from "node:process";
import { resolveDatabasePoolOptions, resolveDatabaseUrl } from "../src/lib/database-url";

const persistentDir =
  process.env.PERSISTENT_STORAGE_PATH ||
  process.env.PERSISTENT_STORAGE ||
  process.env.PERSISTENT_STORAGE_DIR ||
  (process.env.NODE_ENV === "production" ? "/storage" : "");

const adapter = new PrismaPg({
  connectionString: resolveDatabaseUrl(),
  ...resolveDatabasePoolOptions(),
});
const prisma = new PrismaClient({ adapter });

const defaultMediaRoot = persistentDir
  ? path.join(persistentDir, "media")
  : path.join(process.cwd(), "data/media");
const MEDIA_ROOT = path.resolve(process.env.MEDIA_ROOT || defaultMediaRoot);
const LEGACY_TENANT_ID = "tenant_legacy";

const FA_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];
const toFa = (n: number) => String(n).replace(/[0-9]/g, (d) => FA_DIGITS[Number(d)]);

async function writeMedia(
  tenantId: string,
  kind: string,
  filename: string,
  data: Buffer | string,
): Promise<string> {
  const relativeDir = path.posix.join("tenants", tenantId, kind);
  const dir = path.join(MEDIA_ROOT, relativeDir);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, filename), data);
  return path.posix.join(relativeDir, filename);
}

function pageSvg(title: string, text: string, pageNo: number, total: number, bg: string, accent: string, emoji: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 600 800">
  <rect width="600" height="800" fill="${bg}"/>
  <circle cx="300" cy="280" r="160" fill="${accent}" opacity="0.25"/>
  <circle cx="300" cy="280" r="110" fill="${accent}" opacity="0.45"/>
  <text x="300" y="320" font-size="120" text-anchor="middle">${emoji}</text>
  <rect x="40" y="480" width="520" height="240" rx="20" fill="#ffffff" opacity="0.9"/>
  <text x="300" y="530" font-family="Vazirmatn, sans-serif" font-size="28" font-weight="800" fill="#2F2C28" text-anchor="middle">${title}</text>
  <text x="300" y="580" font-family="Vazirmatn, sans-serif" font-size="20" fill="#463B31" text-anchor="middle">${text}</text>
  <text x="300" y="760" font-family="Vazirmatn, sans-serif" font-size="22" font-weight="700" fill="#8A7C67" text-anchor="middle">صفحهٔ ${toFa(pageNo)} از ${toFa(total)}</text>
</svg>`;
}

function coverSvg(title: string, subtitle: string, bg1: string, bg2: string, emoji: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="640" viewBox="0 0 400 640">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${bg1}"/>
      <stop offset="1" stop-color="${bg2}"/>
    </linearGradient>
  </defs>
  <rect width="400" height="640" fill="url(#g)"/>
  <circle cx="200" cy="240" r="120" fill="#ffffff" opacity="0.2"/>
  <circle cx="200" cy="240" r="90" fill="#ffffff" opacity="0.3"/>
  <text x="200" y="275" font-size="110" text-anchor="middle">${emoji}</text>
  <text x="200" y="440" font-family="Vazirmatn, sans-serif" font-size="34" font-weight="800" fill="#ffffff" text-anchor="middle">${title}</text>
  <text x="200" y="490" font-family="Vazirmatn, sans-serif" font-size="20" font-weight="500" fill="#fdf0e6" text-anchor="middle">${subtitle}</text>
</svg>`;
}

function avatarSvg(emoji: string, bg: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">
  <rect width="200" height="200" fill="${bg}"/>
  <text x="100" y="140" font-size="110" text-anchor="middle">${emoji}</text>
</svg>`;
}

/** Generate a multi-phrase melodic WAV audio file (mono, 16-bit PCM). */
function narrativeToneWav(durationSec: number, frequencies: number[]): Buffer {
  const sampleRate = 22050;
  const frames = Math.floor(durationSec * sampleRate);
  const dataSize = frames * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < frames; i++) {
    const tSec = i / sampleRate;
    const noteIdx = Math.floor((tSec / durationSec) * frequencies.length) % frequencies.length;
    const note = frequencies[noteIdx];
    const frac = (tSec % 1.0);
    const env = Math.sin(Math.PI * frac) * 0.28;
    const sample = Math.sin(2 * Math.PI * note * tSec) * env;
    buf.writeInt16LE(Math.max(-1, Math.min(1, sample)) * 0x7fff, 44 + i * 2);
  }
  return buf;
}

async function main() {
  console.log("Seeding demo data…");

  await prisma.tenant.upsert({
    where: { id: LEGACY_TENANT_ID },
    create: {
      id: LEGACY_TENANT_ID,
      slug: "legacy-family",
      name: "کتابخانهٔ خانوادگی",
      plan: "PREMIUM",
      maxMembers: 10,
      maxBooks: 1000,
      maxStorageBytes: 10n * 1024n * 1024n * 1024n,
    },
    update: {},
  });

  const [groupsCount, booksCount, readersCount, readingsCount] = await Promise.all([
    prisma.group.count({ where: { tenantId: LEGACY_TENANT_ID } }),
    prisma.book.count({ where: { tenantId: LEGACY_TENANT_ID } }),
    prisma.readerProfile.count({ where: { tenantId: LEGACY_TENANT_ID } }),
    prisma.reading.count({ where: { tenantId: LEGACY_TENANT_ID } }),
  ]);
  if (groupsCount + booksCount + readersCount + readingsCount > 0) {
    console.log("Legacy tenant already contains application records; demo seed skipped.");
    return;
  }

  const groupsData = [
    { name: "قصه‌های شب", theme: "night" },
    { name: "افسانه‌های کهن", theme: "fables" },
    { name: "قصه‌های حیوانات", theme: "animals" },
    { name: "ماجراجویی", theme: "adventure" },
  ];
  const kadooPages = [
    { title: "سفر پیرزن", text: "یکی بود یکی نبود. پیرزنی قصد رفتن به خانه دخترش را داشت...", emoji: "👵", bg: "#FCF6EC", accent: "#EF9A45" },
    { title: "دیدار با گرگ", text: "در راه گرگی سر رسید و گفت: می‌خورمت! پیرزن گفت: بذار چاق بشم...", emoji: "🐺", bg: "#F5F2EB", accent: "#8A7C67" },
    { title: "دیدار با شیر و ببر", text: "شیر و ببر هم آمدند و پیرزن به آن‌ها هم همین وعده را داد.", emoji: "🦁", bg: "#FCF6EC", accent: "#F6B36A" },
    { title: "در خانه دختر", text: "پیرزن در خانه دخترش حسابی غذا خورد و چاق و چله شد!", emoji: "🍲", bg: "#F5F2EB", accent: "#E8836F" },
    { title: "کدوی قلقله‌زن", text: "پیرزن رفت داخل یک کدوی بزرگ: قلم‌قلم قلقله‌زن، ندیدی یک پیرزن؟", emoji: "🎃", bg: "#FCF6EC", accent: "#EF9A45" },
    { title: "بازگشت به خانه", text: "کدو غلت خورد و غلت خورد تا پیرزن به سلامتی به خانه رسید!", emoji: "🏡", bg: "#F5F2EB", accent: "#7CB2D6" },
  ];
  const bunnyPages = [
    { title: "شب در جنگل", text: "ماه در آسمان می‌درخشید و خرگوش کوچولو آماده خواب بود...", emoji: "🌙", bg: "#2B2740", accent: "#7CB2D6" },
    { title: "راهتاب شبانه", text: "او به سوی ستاره‌ها نگاه کرد و آرزویی کرد.", emoji: "⭐", bg: "#2B2740", accent: "#EF9A45" },
    { title: "خواب شیرین", text: "خرگوش کوچولو چشم‌هایش را بست و به خوابی خوش رفت.", emoji: "💤", bg: "#2B2740", accent: "#C9A2CE" },
  ];

  // Demo media is deterministic and is restored even if the database was already seeded.
  const [
    momPhoto,
    dadPhoto,
    coverKadoo,
    coverBunny,
    kadooAudio,
    bunnyAudio,
    ...pagePaths
  ] = await Promise.all([
    writeMedia(LEGACY_TENANT_ID, "avatars", "mom.svg", avatarSvg("👩", "#E8836F")),
    writeMedia(LEGACY_TENANT_ID, "avatars", "dad.svg", avatarSvg("👨", "#7CB2D6")),
    writeMedia(LEGACY_TENANT_ID, "covers", "kadoo.svg", coverSvg("کدو قلقله‌زن", "افسانهٔ کهن ایرانی", "#EF9A45", "#F6B36A", "🎃")),
    writeMedia(LEGACY_TENANT_ID, "covers", "bunny.svg", coverSvg("خرگوش کوچولو", "قصهٔ شب کودکان", "#7CB2D6", "#5A5896", "🐰")),
    writeMedia(LEGACY_TENANT_ID, "audio", "kadoo-mom.wav", narrativeToneWav(24, [261.63, 293.66, 329.63, 349.23, 392.0, 440.0])),
    writeMedia(LEGACY_TENANT_ID, "audio", "bunny-dad.wav", narrativeToneWav(9, [220.0, 246.94, 261.63, 293.66])),
    ...kadooPages.map((page, index) =>
      writeMedia(
        LEGACY_TENANT_ID,
        "pages",
        `kadoo-${index + 1}.svg`,
        pageSvg(page.title, page.text, index + 1, kadooPages.length, page.bg, page.accent, page.emoji),
      ),
    ),
    ...bunnyPages.map((page, index) =>
      writeMedia(
        LEGACY_TENANT_ID,
        "pages",
        `bunny-${index + 1}.svg`,
        pageSvg(page.title, page.text, index + 1, bunnyPages.length, page.bg, page.accent, page.emoji),
      ),
    ),
  ]);
  const kadooPagePaths = pagePaths.slice(0, kadooPages.length);
  const bunnyPagePaths = pagePaths.slice(kadooPages.length);

  await prisma.$transaction(
    async (tx) => {
      const groups = [];
      for (let index = 0; index < groupsData.length; index += 1) {
        groups.push(
          await tx.group.create({
            data: { tenantId: LEGACY_TENANT_ID, ...groupsData[index], sortOrder: index },
          }),
        );
      }

      const mom = await tx.readerProfile.create({
        data: { tenantId: LEGACY_TENANT_ID, name: "مامان", photoPath: momPhoto, sortOrder: 0 },
      });
      const dad = await tx.readerProfile.create({
        data: { tenantId: LEGACY_TENANT_ID, name: "بابا", photoPath: dadPhoto, sortOrder: 1 },
      });

      const kadooBook = await tx.book.create({
        data: {
          tenantId: LEGACY_TENANT_ID,
          name: "کدو قلقله‌زن",
          description: "داستان پیرزن باهوشی که با یک کدوی بزرگ از دست حیوانات جنگل می‌گریزد.",
          coverPath: coverKadoo,
          groupId: groups[1].id,
          sortOrder: 0,
          publicationStatus: "PUBLISHED",
        },
      });
      const kadooSpreads = [];
      for (let index = 0; index < kadooPagePaths.length; index += 2) {
        kadooSpreads.push(
          await tx.bookSpread.create({
            data: {
              tenantId: LEGACY_TENANT_ID,
              bookId: kadooBook.id,
              index: index / 2,
              pages: {
                create: [
                  {
                    tenantId: LEGACY_TENANT_ID,
                    bookId: kadooBook.id,
                    imagePath: kadooPagePaths[index],
                    index,
                    kind: "IMAGE",
                    side: "RIGHT",
                  },
                  {
                    tenantId: LEGACY_TENANT_ID,
                    bookId: kadooBook.id,
                    imagePath: kadooPagePaths[index + 1],
                    index: index + 1,
                    kind: "IMAGE",
                    side: "LEFT",
                  },
                ],
              },
            },
            include: { pages: true },
          }),
        );
      }
      await tx.reading.create({
        data: {
          tenantId: LEGACY_TENANT_ID,
          bookId: kadooBook.id,
          readerId: mom.id,
          audioPath: kadooAudio,
          durationSec: 24,
          timingStatus: "READY",
          timedLayoutRevision: 1,
          syncPoints: {
            create: kadooPages.map((_page, pageIndex) => ({
              tenantId: LEGACY_TENANT_ID,
              pageIndex,
              timeSec: pageIndex * 4,
            })),
          },
          spreadCues: {
            create: kadooSpreads.map((spread) => ({
              tenantId: LEGACY_TENANT_ID,
              spreadId: spread.id,
              timeSec: spread.index * 8,
              spreadIndexSnapshot: spread.index,
              spreadSignature: spread.pages.map((page) => page.id).sort().join(":"),
            })),
          },
        },
      });

      const bunnyBook = await tx.book.create({
        data: {
          tenantId: LEGACY_TENANT_ID,
          name: "خرگوش کوچولو",
          description: "قصهٔ یک خرگوش کوچک که شب‌هنگام ماه را دنبال می‌کند.",
          coverPath: coverBunny,
          groupId: groups[0].id,
          sortOrder: 0,
          publicationStatus: "PUBLISHED",
        },
      });
      const bunnySpreads = [];
      for (let index = 0; index < bunnyPagePaths.length; index += 2) {
        const hasLeftImage = Boolean(bunnyPagePaths[index + 1]);
        bunnySpreads.push(
          await tx.bookSpread.create({
            data: {
              tenantId: LEGACY_TENANT_ID,
              bookId: bunnyBook.id,
              index: index / 2,
              pages: {
                create: [
                  {
                    tenantId: LEGACY_TENANT_ID,
                    bookId: bunnyBook.id,
                    imagePath: bunnyPagePaths[index],
                    index,
                    kind: "IMAGE",
                    side: "RIGHT",
                  },
                  {
                    tenantId: LEGACY_TENANT_ID,
                    bookId: bunnyBook.id,
                    imagePath: hasLeftImage ? bunnyPagePaths[index + 1] : null,
                    index: index + 1,
                    kind: hasLeftImage ? "IMAGE" : "BLANK",
                    blankRole: hasLeftImage ? null : "PADDING",
                    side: "LEFT",
                  },
                ],
              },
            },
            include: { pages: true },
          }),
        );
      }
      await tx.reading.create({
        data: {
          tenantId: LEGACY_TENANT_ID,
          bookId: bunnyBook.id,
          readerId: dad.id,
          audioPath: bunnyAudio,
          durationSec: 9,
          timingStatus: "READY",
          timedLayoutRevision: 1,
          syncPoints: {
            create: bunnyPages.map((_page, pageIndex) => ({
              tenantId: LEGACY_TENANT_ID,
              pageIndex,
              timeSec: pageIndex * 3,
            })),
          },
          spreadCues: {
            create: bunnySpreads.map((spread) => ({
              tenantId: LEGACY_TENANT_ID,
              spreadId: spread.id,
              timeSec: spread.index * 6,
              spreadIndexSnapshot: spread.index,
              spreadSignature: spread.pages.map((page) => page.id).sort().join(":"),
            })),
          },
        },
      });
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      timeout: 10_000,
    },
  );

  const referencedPaths = [
    momPhoto,
    dadPhoto,
    coverKadoo,
    coverBunny,
    kadooAudio,
    bunnyAudio,
    ...pagePaths,
  ];
  const storageUsedBytes = (
    await Promise.all(referencedPaths.map((item) => fs.stat(path.join(MEDIA_ROOT, item))))
  ).reduce((sum, stat) => sum + BigInt(stat.size), 0n);
  await prisma.tenant.update({
    where: { id: LEGACY_TENANT_ID },
    data: { storageUsedBytes },
  });

  console.log("Seeded 4 groups, 2 readers, 2 books (9 pages total), 2 audio readings.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
