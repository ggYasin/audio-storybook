/* eslint-disable no-restricted-globals */
/**
 * Dedicated page-processing worker. OpenCV is loaded from the app's vendored copy, never a CDN.
 * The worker owns every Mat it creates and returns an ordinary encoded image to the UI.
 */

let cvRuntimePromise;
const cancelled = new Set();

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

async function openCv() {
  if (cvRuntimePromise) return cvRuntimePromise;
  cvRuntimePromise = (async () => {
    if (!self.cv) importScripts("/vendor/opencv.js");
    let runtime = self.cv;
    if (runtime && typeof runtime.then === "function") runtime = await runtime;
    if (runtime && runtime.Mat) return runtime;
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("OpenCV initialization timed out")), 20000);
      if (!runtime) {
        clearTimeout(timeout);
        reject(new Error("OpenCV did not load"));
        return;
      }
      runtime.onRuntimeInitialized = () => {
        clearTimeout(timeout);
        resolve();
      };
    });
    return runtime;
  })();
  try {
    return await cvRuntimePromise;
  } catch (error) {
    cvRuntimePromise = undefined;
    throw error;
  }
}

function rotatedCanvas(bitmap, rotation, maxDimension = 4096) {
  const quarter = rotation % 180 !== 0;
  const sourceWidth = bitmap.width;
  const sourceHeight = bitmap.height;
  const longEdge = Math.max(sourceWidth, sourceHeight);
  const scale = Math.min(1, maxDimension / longEdge);
  const width = Math.max(1, Math.round((quarter ? sourceHeight : sourceWidth) * scale));
  const height = Math.max(1, Math.round((quarter ? sourceWidth : sourceHeight) * scale));
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.translate(width / 2, height / 2);
  context.rotate((rotation * Math.PI) / 180);
  context.drawImage(
    bitmap,
    (-sourceWidth * scale) / 2,
    (-sourceHeight * scale) / 2,
    sourceWidth * scale,
    sourceHeight * scale,
  );
  return canvas;
}

const cornerList = (corners) => [corners.tl, corners.tr, corners.br, corners.bl];

function orderCorners(points) {
  const center = points.reduce(
    (sum, point) => ({ x: sum.x + point.x / 4, y: sum.y + point.y / 4 }),
    { x: 0, y: 0 },
  );
  const ring = [...points].sort(
    (first, second) =>
      Math.atan2(first.y - center.y, first.x - center.x) -
      Math.atan2(second.y - center.y, second.x - center.x),
  );
  let start = 0;
  for (let index = 1; index < 4; index += 1) {
    if (ring[index].x + ring[index].y < ring[start].x + ring[start].y) start = index;
  }
  const [tl, tr, br, bl] = [0, 1, 2, 3].map((offset) => ring[(start + offset) % 4]);
  return { tl, tr, br, bl };
}

function quadArea(corners) {
  const points = cornerList(corners);
  let area = 0;
  for (let index = 0; index < 4; index += 1) {
    const current = points[index];
    const next = points[(index + 1) % 4];
    area += current.x * next.y - next.x * current.y;
  }
  return Math.abs(area) / 2;
}

function isImageBorder(corners, width, height) {
  const expected = { tl: [0, 0], tr: [1, 0], br: [1, 1], bl: [0, 1] };
  return Object.entries(expected).every(([name, expectedPoint]) => {
    const point = corners[name];
    return (
      Math.abs(point.x / width - expectedPoint[0]) <= 0.012 &&
      Math.abs(point.y / height - expectedPoint[1]) <= 0.012
    );
  });
}

function scoreQuad(corners, width, height) {
  const areaFraction = quadArea(corners) / Math.max(1, width * height);
  if (areaFraction < 0.1 || areaFraction > 1.02 || isImageBorder(corners, width, height)) return 0;
  const points = cornerList(corners);
  let angleScore = 1;
  for (let index = 0; index < 4; index += 1) {
    const previous = points[(index + 3) % 4];
    const current = points[index];
    const next = points[(index + 1) % 4];
    const first = { x: previous.x - current.x, y: previous.y - current.y };
    const second = { x: next.x - current.x, y: next.y - current.y };
    const denominator = Math.hypot(first.x, first.y) * Math.hypot(second.x, second.y);
    if (!denominator) return 0;
    const cosine = clamp((first.x * second.x + first.y * second.y) / denominator, -1, 1);
    const degrees = (Math.acos(cosine) * 180) / Math.PI;
    if (degrees < 50 || degrees > 130) return 0;
    angleScore = Math.min(angleScore, 1 - Math.abs(degrees - 90) / 40);
  }
  const top = distance(corners.tl, corners.tr);
  const bottom = distance(corners.bl, corners.br);
  const left = distance(corners.tl, corners.bl);
  const right = distance(corners.tr, corners.br);
  if (!top || !bottom || !left || !right) return 0;
  const balance = Math.min(top, bottom) / Math.max(top, bottom) *
    (Math.min(left, right) / Math.max(left, right));
  if (balance < 0.22) return 0;
  return areaFraction * 0.62 + angleScore * 0.25 + balance * 0.13;
}

function contourPoints(contour) {
  const points = [];
  for (let index = 0; index < contour.data32S.length; index += 2) {
    points.push({ x: contour.data32S[index], y: contour.data32S[index + 1] });
  }
  return points;
}

function rotatedRectPoints(rect) {
  const radians = (rect.angle * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const halfWidth = rect.size.width / 2;
  const halfHeight = rect.size.height / 2;
  return [
    [-halfWidth, -halfHeight],
    [halfWidth, -halfHeight],
    [halfWidth, halfHeight],
    [-halfWidth, halfHeight],
  ].map(([x, y]) => ({
    x: rect.center.x + x * cos - y * sin,
    y: rect.center.y + x * sin + y * cos,
  }));
}

async function detectPage(message) {
  const blob = new Blob([message.buffer], { type: message.mimeType || "image/jpeg" });
  const bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
  const canvas = rotatedCanvas(bitmap, message.rotation || 0, 900);
  bitmap.close();
  const cv = await openCv();
  const resources = [];
  const track = (resource) => {
    resources.push(resource);
    return resource;
  };
  const fullFrame = {
    corners: { tl: { x: 0, y: 0 }, tr: { x: 1, y: 0 }, br: { x: 1, y: 1 }, bl: { x: 0, y: 1 } },
    detected: false,
  };
  try {
    const pixels = canvas.getContext("2d", { willReadFrequently: true }).getImageData(
      0,
      0,
      canvas.width,
      canvas.height,
    );
    const source = track(cv.matFromImageData(pixels));
    const gray = track(new cv.Mat());
    const blurred = track(new cv.Mat());
    cv.cvtColor(source, gray, cv.COLOR_RGBA2GRAY);
    cv.GaussianBlur(gray, blurred, new cv.Size(5, 5), 0, 0, cv.BORDER_DEFAULT);
    const otsuMask = track(new cv.Mat());
    const otsu = cv.threshold(blurred, otsuMask, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU);
    const closeKernel = track(cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(5, 5)));
    const openKernel = track(cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(3, 3)));
    const adaptiveCanny = track(new cv.Mat());
    cv.Canny(blurred, adaptiveCanny, Math.max(20, otsu * 0.5), Math.max(60, otsu));
    cv.morphologyEx(adaptiveCanny, adaptiveCanny, cv.MORPH_CLOSE, closeKernel);
    const sensitiveCanny = track(new cv.Mat());
    cv.Canny(blurred, sensitiveCanny, 25, 80);
    cv.morphologyEx(sensitiveCanny, sensitiveCanny, cv.MORPH_CLOSE, closeKernel);
    const adaptive = track(new cv.Mat());
    cv.adaptiveThreshold(
      blurred,
      adaptive,
      255,
      cv.ADAPTIVE_THRESH_GAUSSIAN_C,
      cv.THRESH_BINARY,
      31,
      10,
    );
    cv.morphologyEx(adaptive, adaptive, cv.MORPH_OPEN, openKernel);

    let best = null;
    for (const variant of [adaptiveCanny, sensitiveCanny, adaptive]) {
      const contours = track(new cv.MatVector());
      const hierarchy = track(new cv.Mat());
      cv.findContours(variant, contours, hierarchy, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);
      const ranked = [];
      for (let index = 0; index < contours.size(); index += 1) {
        const contour = contours.get(index);
        try {
          ranked.push({ index, area: cv.contourArea(contour) });
        } finally {
          contour.delete();
        }
      }
      ranked.sort((first, second) => second.area - first.area);
      for (const rankedContour of ranked.slice(0, 7)) {
        const contour = contours.get(rankedContour.index);
        try {
          const perimeter = cv.arcLength(contour, true);
          let contourBest = null;
          for (const epsilon of [0.02, 0.03, 0.045, 0.06, 0.012]) {
            const approximation = new cv.Mat();
            try {
              cv.approxPolyDP(contour, approximation, epsilon * perimeter, true);
              if (approximation.rows !== 4 || !cv.isContourConvex(approximation)) continue;
              const corners = orderCorners(contourPoints(approximation));
              const score = scoreQuad(corners, canvas.width, canvas.height);
              if (score > 0 && (!contourBest || score > contourBest.score)) {
                contourBest = { corners, score };
              }
            } finally {
              approximation.delete();
            }
          }
          if (!contourBest) {
            const corners = orderCorners(rotatedRectPoints(cv.minAreaRect(contour)));
            const score = scoreQuad(corners, canvas.width, canvas.height) * 0.8;
            if (score > 0) contourBest = { corners, score };
          }
          if (contourBest && (!best || contourBest.score > best.score)) best = contourBest;
        } finally {
          contour.delete();
        }
      }
    }
    if (!best) return fullFrame;
    return {
      detected: true,
      corners: Object.fromEntries(
        Object.entries(best.corners).map(([name, point]) => [
          name,
          { x: point.x / canvas.width, y: point.y / canvas.height },
        ]),
      ),
    };
  } catch {
    return fullFrame;
  } finally {
    for (let index = resources.length - 1; index >= 0; index -= 1) {
      try {
        resources[index].delete();
      } catch {
        // OpenCV can release an intermediate while unwinding a failed operation.
      }
    }
  }
}

const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

function outputSize(corners, width, height) {
  const px = {
    tl: { x: corners.tl.x * width, y: corners.tl.y * height },
    tr: { x: corners.tr.x * width, y: corners.tr.y * height },
    br: { x: corners.br.x * width, y: corners.br.y * height },
    bl: { x: corners.bl.x * width, y: corners.bl.y * height },
  };
  const naturalWidth = (distance(px.tl, px.tr) + distance(px.bl, px.br)) / 2;
  const naturalHeight = (distance(px.tl, px.bl) + distance(px.tr, px.br)) / 2;
  const scale = Math.min(1, 2560 / Math.max(naturalWidth, naturalHeight));
  return {
    px,
    width: Math.max(1, Math.round(naturalWidth * scale)),
    height: Math.max(1, Math.round(naturalHeight * scale)),
  };
}

function isFullFrame(corners) {
  const expected = { tl: [0, 0], tr: [1, 0], br: [1, 1], bl: [0, 1] };
  return Object.entries(expected).every(
    ([name, point]) =>
      Math.abs(corners[name].x - point[0]) < 0.002 &&
      Math.abs(corners[name].y - point[1]) < 0.002,
  );
}

async function rectifyWithOpenCv(source, corners) {
  if (isFullFrame(corners) && Math.max(source.width, source.height) <= 2560) return source;
  const { px, width, height } = outputSize(corners, source.width, source.height);
  const cv = await openCv();
  const mats = [];
  const track = (mat) => {
    mats.push(mat);
    return mat;
  };
  try {
    const sourceData = source.getContext("2d", { willReadFrequently: true }).getImageData(
      0,
      0,
      source.width,
      source.height,
    );
    const sourceMat = track(cv.matFromImageData(sourceData));
    const destination = track(new cv.Mat());
    const from = track(
      cv.matFromArray(4, 1, cv.CV_32FC2, [
        px.tl.x,
        px.tl.y,
        px.tr.x,
        px.tr.y,
        px.br.x,
        px.br.y,
        px.bl.x,
        px.bl.y,
      ]),
    );
    const to = track(
      cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, width, 0, width, height, 0, height]),
    );
    const transform = track(cv.getPerspectiveTransform(from, to));
    cv.warpPerspective(
      sourceMat,
      destination,
      transform,
      new cv.Size(width, height),
      cv.INTER_LINEAR,
      cv.BORDER_REPLICATE,
      new cv.Scalar(),
    );
    const pixels = new Uint8ClampedArray(destination.data);
    const result = new OffscreenCanvas(width, height);
    result.getContext("2d").putImageData(new ImageData(pixels, width, height), 0, 0);
    return result;
  } finally {
    for (let index = mats.length - 1; index >= 0; index -= 1) {
      try {
        mats[index].delete();
      } catch {
        // A failed OpenCV operation can release an intermediate itself.
      }
    }
  }
}

function cropFallback(source, corners) {
  const points = Object.values(corners);
  const minX = clamp(Math.min(...points.map((point) => point.x)), 0, 1);
  const maxX = clamp(Math.max(...points.map((point) => point.x)), 0, 1);
  const minY = clamp(Math.min(...points.map((point) => point.y)), 0, 1);
  const maxY = clamp(Math.max(...points.map((point) => point.y)), 0, 1);
  const sx = Math.round(minX * source.width);
  const sy = Math.round(minY * source.height);
  const sw = Math.max(1, Math.round((maxX - minX) * source.width));
  const sh = Math.max(1, Math.round((maxY - minY) * source.height));
  const scale = Math.min(1, 2560 / Math.max(sw, sh));
  const result = new OffscreenCanvas(Math.max(1, Math.round(sw * scale)), Math.max(1, Math.round(sh * scale)));
  result.getContext("2d").drawImage(source, sx, sy, sw, sh, 0, 0, result.width, result.height);
  return result;
}

function centerGutter(source, gutter) {
  const split = clamp(Math.round(source.width * gutter), 2, source.width - 2);
  const output = new OffscreenCanvas(source.width, source.height);
  const context = output.getContext("2d");
  const half = Math.floor(source.width / 2);
  context.drawImage(source, 0, 0, split, source.height, 0, 0, half, source.height);
  context.drawImage(
    source,
    split,
    0,
    source.width - split,
    source.height,
    half,
    0,
    source.width - half,
    source.height,
  );
  return output;
}

function qualityWarnings(data, width, height) {
  const stride = Math.max(4, Math.floor(Math.max(width, height) / 220) * 4);
  let count = 0;
  let sum = 0;
  let square = 0;
  let edges = 0;
  let clipped = 0;
  for (let index = 0; index < data.length; index += stride) {
    const luma = data[index] * 0.2126 + data[index + 1] * 0.7152 + data[index + 2] * 0.0722;
    sum += luma;
    square += luma * luma;
    if (luma > 247) clipped += 1;
    if (index >= width * 4) {
      const previous = index - width * 4;
      const previousLuma =
        data[previous] * 0.2126 + data[previous + 1] * 0.7152 + data[previous + 2] * 0.0722;
      edges += Math.abs(luma - previousLuma);
    }
    count += 1;
  }
  const mean = sum / Math.max(1, count);
  const contrast = Math.sqrt(Math.max(0, square / Math.max(1, count) - mean * mean));
  const focus = edges / Math.max(1, count);
  const warnings = [];
  if (width * height < 640 * 480) warnings.push("low-resolution");
  if (mean < 62) warnings.push("dark");
  if (mean > 226) warnings.push("bright");
  if (clipped / Math.max(1, count) > 0.12) warnings.push("glare");
  if (focus < 6 || contrast < 18) warnings.push("blur");
  return warnings;
}

function enhanceFallback(source, preset, intensity) {
  if (preset === "original" || intensity <= 0) return source;
  const context = source.getContext("2d", { willReadFrequently: true });
  const image = context.getImageData(0, 0, source.width, source.height);
  const data = image.data;
  let red = 0;
  let green = 0;
  let blue = 0;
  let samples = 0;
  const sampleStep = Math.max(4, Math.floor(data.length / 120000 / 4) * 4);
  for (let index = 0; index < data.length; index += sampleStep) {
    red += data[index];
    green += data[index + 1];
    blue += data[index + 2];
    samples += 1;
  }
  red /= samples;
  green /= samples;
  blue /= samples;
  const neutral = (red + green + blue) / 3;
  const gains = [clamp(neutral / Math.max(red, 1), 0.82, 1.18), clamp(neutral / Math.max(green, 1), 0.82, 1.18), clamp(neutral / Math.max(blue, 1), 0.82, 1.18)];

  for (let index = 0; index < data.length; index += 4) {
    const original = [data[index], data[index + 1], data[index + 2]];
    let r = original[0];
    let g = original[1];
    let b = original[2];
    if (preset === "auto" || preset === "color") {
      r *= gains[0];
      g *= gains[1];
      b *= gains[2];
    }
    const gray = r * 0.2126 + g * 0.7152 + b * 0.0722;
    if (preset === "bw") {
      const value = gray < 172 ? clamp((gray - 96) * 1.85 + 96, 0, 255) : clamp((gray - 172) * 0.7 + 210, 0, 255);
      r = value;
      g = value;
      b = value;
    } else {
      const contrast = preset === "clear" ? 1.34 : preset === "color" ? 1.13 : 1.16;
      r = (r - 128) * contrast + 133;
      g = (g - 128) * contrast + 133;
      b = (b - 128) * contrast + 133;
      if (preset === "color") {
        const saturation = 1.16;
        r = gray + (r - gray) * saturation;
        g = gray + (g - gray) * saturation;
        b = gray + (b - gray) * saturation;
      }
    }
    data[index] = clamp(Math.round(original[0] + (r - original[0]) * intensity), 0, 255);
    data[index + 1] = clamp(Math.round(original[1] + (g - original[1]) * intensity), 0, 255);
    data[index + 2] = clamp(Math.round(original[2] + (b - original[2]) * intensity), 0, 255);
  }
  context.putImageData(image, 0, 0);
  return source;
}

/**
 * Scanner-style enhancement: estimate local illumination, flatten shadows, apply CLAHE for text
 * contrast, then a bounded unsharp mask. B&W uses a local adaptive threshold instead of one global
 * cutoff, so text remains readable across a curved or unevenly-lit spread.
 */
async function enhanceWithOpenCv(source, preset, intensity, requestedProfile) {
  if (preset === "original" || intensity <= 0) return source;
  const cv = await openCv();
  const resources = [];
  const track = (resource) => {
    resources.push(resource);
    return resource;
  };
  const profile = {
    localContrast: clamp(Number(requestedProfile?.localContrast) || 0, 0, 1),
    claheClip: clamp(Number(requestedProfile?.claheClip) || 1, 1, 4),
    sharpen: clamp(Number(requestedProfile?.sharpen) || 0, 0, 0.4),
    desaturate: clamp(Number(requestedProfile?.desaturate) || 0, 0, 0.75),
    adaptiveBw: Boolean(requestedProfile?.adaptiveBw),
  };
  try {
    const context = source.getContext("2d", { willReadFrequently: true });
    const originalImage = context.getImageData(0, 0, source.width, source.height);
    const original = originalImage.data;
    const sourceMat = track(cv.matFromImageData(originalImage));
    const gray = track(new cv.Mat());
    const illumination = track(new cv.Mat());
    const normalized = track(new cv.Mat());
    const localContrast = track(new cv.Mat());
    const detailBlur = track(new cv.Mat());
    const sharpened = track(new cv.Mat());
    cv.cvtColor(sourceMat, gray, cv.COLOR_RGBA2GRAY);

    let kernelSize = Math.round(Math.max(source.width, source.height) / 24);
    kernelSize = clamp(kernelSize % 2 === 0 ? kernelSize + 1 : kernelSize, 31, 101);
    cv.GaussianBlur(
      gray,
      illumination,
      new cv.Size(kernelSize, kernelSize),
      0,
      0,
      cv.BORDER_REPLICATE,
    );
    // Division by the broad illumination field removes page curl/table shadows while preserving
    // ink. A failure here falls through to the deterministic canvas implementation below.
    cv.divide(gray, illumination, normalized, 225);
    if (typeof cv.CLAHE === "function") {
      const clahe = track(new cv.CLAHE(profile.claheClip, new cv.Size(8, 8)));
      clahe.apply(normalized, localContrast);
    } else {
      cv.equalizeHist(normalized, localContrast);
    }
    cv.GaussianBlur(localContrast, detailBlur, new cv.Size(0, 0), 1.05);
    cv.addWeighted(
      localContrast,
      1 + profile.sharpen,
      detailBlur,
      -profile.sharpen,
      0,
      sharpened,
    );

    let targetLuma = sharpened;
    if (profile.adaptiveBw) {
      targetLuma = track(new cv.Mat());
      const shortest = Math.min(source.width, source.height);
      let blockSize = clamp(Math.round(shortest / 28), 21, 61);
      if (blockSize % 2 === 0) blockSize += 1;
      cv.adaptiveThreshold(
        sharpened,
        targetLuma,
        255,
        cv.ADAPTIVE_THRESH_GAUSSIAN_C,
        cv.THRESH_BINARY,
        blockSize,
        9,
      );
    }

    const local = targetLuma.data;
    let redMean = 0;
    let greenMean = 0;
    let blueMean = 0;
    let samples = 0;
    const sampleStep = Math.max(4, Math.floor(original.length / 120000 / 4) * 4);
    for (let index = 0; index < original.length; index += sampleStep) {
      redMean += original[index];
      greenMean += original[index + 1];
      blueMean += original[index + 2];
      samples += 1;
    }
    redMean /= Math.max(1, samples);
    greenMean /= Math.max(1, samples);
    blueMean /= Math.max(1, samples);
    const neutral = (redMean + greenMean + blueMean) / 3;
    const gains = [
      clamp(neutral / Math.max(redMean, 1), 0.86, 1.14),
      clamp(neutral / Math.max(greenMean, 1), 0.86, 1.14),
      clamp(neutral / Math.max(blueMean, 1), 0.86, 1.14),
    ];
    const result = new Uint8ClampedArray(original);
    for (let pixel = 0, index = 0; index < original.length; pixel += 1, index += 4) {
      const sourceLuma =
        original[index] * 0.2126 + original[index + 1] * 0.7152 + original[index + 2] * 0.0722;
      if (profile.adaptiveBw) {
        const value = clamp(
          Math.round(sourceLuma + (local[pixel] - sourceLuma) * intensity),
          0,
          255,
        );
        result[index] = value;
        result[index + 1] = value;
        result[index + 2] = value;
        continue;
      }

      const correctedLuma = sourceLuma + (local[pixel] - sourceLuma) * profile.localContrast;
      const lumaScale = correctedLuma / Math.max(8, sourceLuma);
      let red = original[index] * lumaScale;
      let green = original[index + 1] * lumaScale;
      let blue = original[index + 2] * lumaScale;
      if (preset === "auto" || preset === "color") {
        const whiteBalance = preset === "color" ? intensity : intensity * 0.7;
        red *= 1 + (gains[0] - 1) * whiteBalance;
        green *= 1 + (gains[1] - 1) * whiteBalance;
        blue *= 1 + (gains[2] - 1) * whiteBalance;
      }
      if (profile.desaturate > 0) {
        red += (correctedLuma - red) * profile.desaturate;
        green += (correctedLuma - green) * profile.desaturate;
        blue += (correctedLuma - blue) * profile.desaturate;
      } else if (preset === "color") {
        const saturation = 0.18 * intensity;
        red += (red - correctedLuma) * saturation;
        green += (green - correctedLuma) * saturation;
        blue += (blue - correctedLuma) * saturation;
      }
      result[index] = clamp(Math.round(red), 0, 255);
      result[index + 1] = clamp(Math.round(green), 0, 255);
      result[index + 2] = clamp(Math.round(blue), 0, 255);
    }
    const output = new OffscreenCanvas(source.width, source.height);
    output.getContext("2d").putImageData(
      new ImageData(result, source.width, source.height),
      0,
      0,
    );
    return output;
  } finally {
    for (let index = resources.length - 1; index >= 0; index -= 1) {
      try {
        resources[index].delete();
      } catch {
        // OpenCV can release an intermediate while unwinding a failed operation.
      }
    }
  }
}

async function processPage(message) {
  const blob = new Blob([message.buffer], { type: message.mimeType || "image/jpeg" });
  const bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
  let canvas = rotatedCanvas(bitmap, message.recipe.rotation);
  bitmap.close();
  const originalData = canvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height);
  const warnings = qualityWarnings(originalData.data, canvas.width, canvas.height);
  try {
    canvas = await rectifyWithOpenCv(canvas, message.recipe.corners);
  } catch {
    canvas = cropFallback(canvas, message.recipe.corners);
  }
  if (message.pageMode === "DOUBLE_SPREAD") {
    canvas = centerGutter(canvas, message.recipe.gutter);
  }
  let enhancementEngine = "opencv";
  try {
    canvas = await enhanceWithOpenCv(
      canvas,
      message.recipe.preset,
      message.recipe.intensity,
      message.enhancement,
    );
  } catch {
    enhancementEngine = "canvas-fallback";
    canvas = enhanceFallback(canvas, message.recipe.preset, message.recipe.intensity);
  }
  const output = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.9 });
  return {
    blob: output,
    width: canvas.width,
    height: canvas.height,
    warnings,
    enhancementEngine,
  };
}

self.onmessage = async (event) => {
  const message = event.data;
  if (message.type === "cancel") {
    cancelled.add(message.id);
    setTimeout(() => cancelled.delete(message.id), 60000);
    return;
  }
  if (message.type === "detect") {
    try {
      const result = await detectPage(message);
      if (cancelled.delete(message.id)) return;
      self.postMessage({ type: "detect-result", id: message.id, ...result });
    } catch (error) {
      if (cancelled.delete(message.id)) return;
      self.postMessage({
        type: "error",
        id: message.id,
        message: error instanceof Error ? error.message : "Page detection failed",
      });
    }
    return;
  }
  if (message.type !== "process") return;
  try {
    const result = await processPage(message);
    if (cancelled.delete(message.id)) return;
    const buffer = await result.blob.arrayBuffer();
    self.postMessage(
      {
        type: "result",
        id: message.id,
        buffer,
        mimeType: result.blob.type,
        width: result.width,
        height: result.height,
        warnings: result.warnings,
        enhancementEngine: result.enhancementEngine,
      },
      [buffer],
    );
  } catch (error) {
    if (cancelled.delete(message.id)) return;
    self.postMessage({
      type: "error",
      id: message.id,
      message: error instanceof Error ? error.message : "Page processing failed",
    });
  }
};
