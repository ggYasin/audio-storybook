import { PrismaClient } from "@prisma/client";
import { promises as fs } from "node:fs";
import path from "node:path";

const persistentDir =
  process.env.PERSISTENT_STORAGE_PATH ||
  process.env.PERSISTENT_STORAGE ||
  process.env.PERSISTENT_STORAGE_DIR ||
  (process.env.NODE_ENV === "production" ? "/storage" : "");
if (persistentDir && !process.env.DATABASE_URL) {
  const dbPath = path.resolve(persistentDir, "app.db");
  process.env.DATABASE_URL = `file:${dbPath}`;
}

const prisma = new PrismaClient();
const defaultMediaRoot = persistentDir
  ? path.join(persistentDir, "media")
  : path.join(process.cwd(), "data/media");
const MEDIA_ROOT = path.resolve(process.env.MEDIA_ROOT || defaultMediaRoot);

const FA_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];
const toFa = (n: number) => String(n).replace(/[0-9]/g, (d) => FA_DIGITS[Number(d)]);

async function writeMedia(kind: string, filename: string, data: Buffer | string): Promise<string> {
  const dir = path.join(MEDIA_ROOT, kind);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, filename), data);
  return `${kind}/${filename}`;
}

function pageSvg(pageNo: number, total: number, bg: string, accent: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 600 800">
  <rect width="600" height="800" fill="${bg}"/>
  <circle cx="300" cy="320" r="150" fill="${accent}" opacity="0.35"/>
  <circle cx="300" cy="320" r="96" fill="${accent}" opacity="0.55"/>
  <text x="300" y="360" font-family="Vazirmatn, sans-serif" font-size="150" font-weight="800" fill="#fff" text-anchor="middle">${toFa(pageNo)}</text>
  <text x="300" y="560" font-family="Vazirmatn, sans-serif" font-size="46" font-weight="700" fill="#463b31" text-anchor="middle">صفحهٔ ${toFa(pageNo)} از ${toFa(total)}</text>
  <text x="300" y="630" font-family="Vazirmatn, sans-serif" font-size="30" fill="#8a7c67" text-anchor="middle">قصهٔ خرگوش کوچولو</text>
</svg>`;
}

function coverSvg(title: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="640" viewBox="0 0 400 640">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#E8836F"/><stop offset="1" stop-color="#F09E86"/></linearGradient></defs>
  <rect width="400" height="640" fill="url(#g)"/>
  <circle cx="200" cy="240" r="110" fill="#fff" opacity="0.25"/>
  <text x="200" y="270" font-family="Baloo Bhaijaan 2, Vazirmatn, sans-serif" font-size="120" text-anchor="middle">🐰</text>
  <text x="200" y="470" font-family="Vazirmatn, sans-serif" font-size="40" font-weight="800" fill="#fff" text-anchor="middle">${title}</text>
</svg>`;
}

function avatarSvg(emoji: string, bg: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">
  <rect width="200" height="200" fill="${bg}"/>
  <text x="100" y="140" font-size="110" text-anchor="middle">${emoji}</text>
</svg>`;
}

/** Generate a gentle multi-tone WAV of `seconds` length (mono, 16-bit PCM). */
function toneWav(seconds: number): Buffer {
  const sampleRate = 22050;
  const frames = Math.floor(seconds * sampleRate);
  const notes = [261.63, 329.63, 392.0, 329.63, 293.66, 349.23]; // a calm C-major-ish motif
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
    const note = notes[Math.floor(tSec) % notes.length];
    // soft attack/decay envelope per second
    const frac = tSec - Math.floor(tSec);
    const env = Math.sin(Math.PI * frac) * 0.25;
    const sample = Math.sin(2 * Math.PI * note * tSec) * env;
    buf.writeInt16LE(Math.max(-1, Math.min(1, sample)) * 0x7fff, 44 + i * 2);
  }
  return buf;
}

async function main() {
  console.log("Seeding demo data…");

  // Never replace operator content. Container startup already seeds only a brand-new DB, and this
  // guard also makes a manual `db:seed` invocation safe and idempotent.
  const [groupsCount, booksCount, readersCount, readingsCount] = await Promise.all([
    prisma.group.count(),
    prisma.book.count(),
    prisma.readerProfile.count(),
    prisma.reading.count(),
  ]);
  if (groupsCount + booksCount + readersCount + readingsCount > 0) {
    console.log("Database already contains content; demo seed skipped without changing existing data.");
    return;
  }

  const groupsData = [
    { name: "قصه‌های شب", theme: "night" },
    { name: "قصه‌های حیوانات", theme: "animals" },
    { name: "شعرها و ترانه‌ها", theme: "songs" },
    { name: "ماجراجویی", theme: "adventure" },
  ];
  const groups = [];
  for (let i = 0; i < groupsData.length; i++) {
    groups.push(await prisma.group.create({ data: { ...groupsData[i], sortOrder: i } }));
  }

  // Readers with generated avatars.
  const dadPhoto = await writeMedia("avatars", "dad.svg", avatarSvg("👨", "#7CB2D6"));
  const momPhoto = await writeMedia("avatars", "mom.svg", avatarSvg("👩", "#E8836F"));
  const dad = await prisma.readerProfile.create({ data: { name: "بابا", photoPath: dadPhoto, sortOrder: 0 } });
  await prisma.readerProfile.create({ data: { name: "مامان", photoPath: momPhoto, sortOrder: 1 } });

  // A fully-populated book in the animals group.
  const cover = await writeMedia("covers", "bunny.svg", coverSvg("خرگوش کوچولو"));
  const book = await prisma.book.create({
    data: {
      name: "خرگوش کوچولو",
      description: "قصهٔ یک خرگوش کوچک که شب‌هنگام ماه را دنبال می‌کند.",
      coverPath: cover,
      groupId: groups[1].id,
      sortOrder: 0,
    },
  });

  const pageColors = ["#5A5896", "#83B48C", "#F1A863", "#7CB2D6", "#C9A2CE", "#E8836F"];
  const totalPages = pageColors.length;
  for (let i = 0; i < totalPages; i++) {
    const rel = await writeMedia("pages", `bunny-${i + 1}.svg`, pageSvg(i + 1, totalPages, "#FCF6EC", pageColors[i]));
    await prisma.page.create({ data: { bookId: book.id, imagePath: rel, index: i } });
  }

  // A reading: a ~12s tone with a page turn every 2s.
  const secondsPerPage = 2;
  const audioRel = await writeMedia("audio", "bunny-dad.wav", toneWav(totalPages * secondsPerPage));
  const reading = await prisma.reading.create({
    data: {
      bookId: book.id,
      readerId: dad.id,
      audioPath: audioRel,
      durationSec: totalPages * secondsPerPage,
    },
  });
  for (let i = 0; i < totalPages; i++) {
    await prisma.syncPoint.create({
      data: { readingId: reading.id, pageIndex: i, timeSec: i * secondsPerPage },
    });
  }

  console.log(`Seeded ${groups.length} groups, 2 readers, 1 book (${totalPages} pages), 1 reading.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
