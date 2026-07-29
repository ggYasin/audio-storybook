import { copyFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const source = fileURLToPath(
  new URL("../node_modules/@techstark/opencv-js/dist/opencv.js", import.meta.url),
);
const targetDirectory = fileURLToPath(new URL("../public/vendor/", import.meta.url));
const target = fileURLToPath(new URL("../public/vendor/opencv.js", import.meta.url));

await mkdir(targetDirectory, { recursive: true });
await copyFile(source, target);
