"use client";

/** Downscale an image File to a JPEG data URI (maxDim px) — for AI upload. */
export function fileToResizedDataUrl(file: File, maxDim = 1280, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("خواندن فایل ناموفق بود"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("فایل تصویر معتبر نیست"));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) return reject(new Error("canvas پشتیبانی نمی‌شود"));
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

/** Downscale a base64 image (from the AI) to a small WebP data URI for offline storage. */
export function shrinkDataUrl(dataUrl: string, maxDim = 320, quality = 0.8): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error("تصویر نامعتبر"));
    img.onload = () => {
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale);
      const h = Math.round(img.height * scale);
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject(new Error("canvas پشتیبانی نمی‌شود"));
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL("image/webp", quality));
    };
    img.src = dataUrl;
  });
}

/** Crop a sub-region of an image. bbox = [x1, y1, x2, y2] normalized to 0–1000
 *  (top-left origin) as returned by the vision model. Resolves "" when the box
 *  is too small or invalid to be a usable illustration. */
export function cropDataUrl(dataUrl: string, bbox: number[], maxDim = 320, quality = 0.82): Promise<string> {
  return new Promise((resolve) => {
    const [x1n, y1n, x2n, y2n] = bbox;
    if (![x1n, y1n, x2n, y2n].every((v) => typeof v === "number" && isFinite(v))) return resolve("");
    const img = new Image();
    img.onerror = () => resolve("");
    img.onload = () => {
      const w = img.width;
      const h = img.height;
      const sx = Math.max(0, Math.min(w - 1, Math.round((Math.min(x1n, x2n) / 1000) * w)));
      const sy = Math.max(0, Math.min(h - 1, Math.round((Math.min(y1n, y2n) / 1000) * h)));
      const ex = Math.max(1, Math.min(w, Math.round((Math.max(x1n, x2n) / 1000) * w)));
      const ey = Math.max(1, Math.min(h, Math.round((Math.max(y1n, y2n) / 1000) * h)));
      const cw = ex - sx;
      const ch = ey - sy;
      // too small / degenerate → not a usable illustration
      if (cw < 24 || ch < 24 || cw * ch < 0.002 * w * h) return resolve("");
      const scale = Math.min(1, maxDim / Math.max(cw, ch));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(cw * scale));
      canvas.height = Math.max(1, Math.round(ch * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) return resolve("");
      ctx.drawImage(img, sx, sy, cw, ch, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/webp", quality));
    };
    img.src = dataUrl;
  });
}
