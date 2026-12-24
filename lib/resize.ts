// Resize photos in the browser before upload.
//
// We produce TWO sizes per photo:
//   • data      — ~1024px, used for writing the listing (needs detail: tags, etc.)
//   • previewUrl — ~400px thumbnail, used for on-screen display AND for the
//                  sort step (which only needs to tell items apart). Keeping the
//                  sort payload tiny avoids Vercel's 4.5 MB request-body limit
//                  when a whole batch is sent at once.

import { photoMonth } from "./photo-month";

const FULL_DIM = 1024;
const FULL_QUALITY = 0.82;
const THUMB_DIM = 360;
const THUMB_QUALITY = 0.5;

export interface ResizedImage {
  uploadData: string;
  mediaType: "image/jpeg";
  data: string; // base64 (no prefix) ~1024px — for listing analysis
  previewUrl: string; // data url ~400px — for display + sorting
  takenMonth?: string; // "2026-12", for the SKU; the copies above lose the date
}

export async function resizeImage(file: File): Promise<ResizedImage> {
  const bitmap = await loadBitmap(file);
  const full = drawToJpeg(bitmap, FULL_DIM, FULL_QUALITY);
  // The file on the computer is not kept (12 Dec 2026): only these copies, so
  // the photos' folder can be moved before posting. Upload a high-detail
  // derivative bounded for Vercel.
  let upload = drawToJpeg(bitmap, 2400, 0.9);
  if (upload.length > 2_700_000) upload = drawToJpeg(bitmap, 2000, 0.8);
  if (upload.length > 2_700_000) upload = drawToJpeg(bitmap, 1600, 0.75);
  if (upload.length > 2_700_000)
    throw new Error("Photo is too large to upload.");
  const thumb = drawToJpeg(bitmap, THUMB_DIM, THUMB_QUALITY);
  if ("close" in bitmap) bitmap.close();
  const takenMonth = await photoMonth(file);
  return {
    uploadData: upload.split(",")[1],
    mediaType: "image/jpeg",
    data: full.split(",")[1],
    previewUrl: thumb,
    ...(takenMonth ? { takenMonth } : {}),
  };
}

/**
 * A photo brought back from the cloud: its eBay-size copy is kept as is, the
 * analysis copy and the small preview are made from it again, exactly as on
 * the device where it was taken (11 Nov 2026).
 */
export async function derivedCopies(
  jpeg: Blob,
): Promise<{ data: string; previewUrl: string }> {
  const bitmap = await loadBitmap(jpeg);
  const full = drawToJpeg(bitmap, FULL_DIM, FULL_QUALITY);
  const thumb = drawToJpeg(bitmap, THUMB_DIM, THUMB_QUALITY);
  if ("close" in bitmap) bitmap.close();
  return { data: full.split(",")[1], previewUrl: thumb };
}

function drawToJpeg(
  src: ImageBitmap | HTMLImageElement,
  maxDim: number,
  quality: number,
): string {
  const w = "width" in src ? src.width : 0;
  const h = "height" in src ? src.height : 0;
  const { width, height } = scaleDown(w, h, maxDim);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not process image.");
  ctx.drawImage(src, 0, 0, width, height);
  return canvas.toDataURL("image/jpeg", quality);
}

function scaleDown(w: number, h: number, max: number) {
  if (w <= max && h <= max) return { width: w, height: h };
  const ratio = Math.min(max / w, max / h);
  return { width: Math.round(w * ratio), height: Math.round(h * ratio) };
}

async function loadBitmap(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file);
    } catch {
      // Fall through to the <img> path (e.g. some HEIC/Safari cases).
    }
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read this image file."));
    };
    img.src = url;
  });
}

/**
 * The photos the AI reads, made to fit one request (the seller, 12 Dec 2026:
 * a powder compact with 16 photos failed with "Invalid request body." — its
 * photos came to 3.9 MB, over the server's 3.8 MB limit for photos). When
 * they are over `budget` characters of base64, every photo is drawn again a
 * little smaller, until they fit: the AI still sees every photo. Under the
 * budget nothing changes.
 */
export const ANALYSIS_PHOTO_BUDGET = 3_200_000;

export function photoScaleFor(total: number, budget: number): number {
  if (total <= budget) return 1;
  // Size grows with the area, so the side shrinks by the square root;
  // a little extra so one pass is usually enough.
  return Math.max(0.3, Math.sqrt(budget / total) * 0.92);
}

export async function fitPhotosForAnalysis<T extends { mediaType: string; data: string }>(
  imgs: T[],
  budget = ANALYSIS_PHOTO_BUDGET,
): Promise<T[]> {
  let out = imgs;
  for (let pass = 0; pass < 3; pass++) {
    const total = out.reduce((n, x) => n + x.data.length, 0);
    const scale = photoScaleFor(total, budget);
    if (scale === 1) return out;
    out = await Promise.all(
      out.map(async (x) => {
        const bytes = Uint8Array.from(atob(x.data), (c) => c.charCodeAt(0));
        const bitmap = await loadBitmap(new Blob([bytes], { type: x.mediaType }));
        const w = "width" in bitmap ? bitmap.width : 0;
        const h = "height" in bitmap ? bitmap.height : 0;
        const side = Math.max(200, Math.round(Math.max(w, h) * scale));
        const jpeg = drawToJpeg(bitmap, side, 0.8);
        if ("close" in bitmap) bitmap.close();
        return { ...x, mediaType: "image/jpeg", data: jpeg.split(",")[1] };
      }),
    );
  }
  return out;
}
