import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const root = process.cwd();
const svgPath = path.join(root, "src/app/icon.svg");
const iconsDir = path.join(root, "public/icons");
const screenshotsDir = path.join(root, "public/screenshots");

async function generate() {
  await fs.mkdir(iconsDir, { recursive: true });
  await fs.mkdir(screenshotsDir, { recursive: true });

  const svgBuffer = await fs.readFile(svgPath);

  // Standard icons
  await sharp(svgBuffer).resize(192, 192).png().toFile(path.join(iconsDir, "icon-192.png"));
  await sharp(svgBuffer).resize(512, 512).png().toFile(path.join(iconsDir, "icon-512.png"));
  await sharp(svgBuffer).resize(180, 180).png().toFile(path.join(iconsDir, "apple-touch-icon.png"));

  // Maskable icons (padded with background color #FCF6EC)
  const maskableBg = { r: 0xfc, g: 0xf6, b: 0xec, alpha: 1 };
  
  // 192 maskable
  const resized192 = await sharp(svgBuffer).resize(134, 134).toBuffer();
  await sharp({
    create: {
      width: 192,
      height: 192,
      channels: 4,
      background: maskableBg,
    },
  })
    .composite([{ input: resized192, top: 29, left: 29 }])
    .png()
    .toFile(path.join(iconsDir, "icon-maskable-192.png"));

  // 512 maskable
  const resized512 = await sharp(svgBuffer).resize(358, 358).toBuffer();
  await sharp({
    create: {
      width: 512,
      height: 512,
      channels: 4,
      background: maskableBg,
    },
  })
    .composite([{ input: resized512, top: 77, left: 77 }])
    .png()
    .toFile(path.join(iconsDir, "icon-maskable-512.png"));

  console.log("Icons successfully generated in public/icons/");
}

generate().catch(console.error);
