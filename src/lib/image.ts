/**
 * Downscales and re-encodes an image in the browser before upload. This keeps
 * payloads tiny (well under the Server Action body limit) so users can pick any
 * photo — even a huge one straight from a phone — without it failing or needing
 * to know about sizes/formats. Output is WebP.
 */
export async function downscaleImageToWebp(
  file: File | Blob,
  maxDim = 1600,
  quality = 0.82,
): Promise<Blob> {
  const safeMaxDim = Number.isFinite(maxDim) && maxDim > 0 ? maxDim : 1600;
  const safeQuality = Number.isFinite(quality) ? Math.min(1, Math.max(0.05, quality)) : 0.82;
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  let canvas: HTMLCanvasElement | null = null;
  try {
    if (bitmap.width <= 0 || bitmap.height <= 0) {
      throw new Error("Invalid image dimensions");
    }
    const scale = Math.min(1, safeMaxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable");
    ctx.drawImage(bitmap, 0, 0, width, height);

    const targetCanvas = canvas;
    const blob = await new Promise<Blob | null>((resolve) =>
      targetCanvas.toBlob(resolve, "image/webp", safeQuality),
    );
    if (!blob) throw new Error("Image encode failed");
    return blob;
  } finally {
    bitmap.close();
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}
