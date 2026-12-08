export type SupportedImageMime = "image/jpeg" | "image/png" | "image/webp";

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

/**
 * Verifies the leading binary magic bytes of an image buffer match the
 * declared MIME type. Prevents MIME-spoofed HTML/SVG/script uploads into
 * public Supabase Storage buckets.
 */
export function matchesImageHeader(bytes: Uint8Array, declaredMime: SupportedImageMime): boolean {
  switch (declaredMime) {
    case "image/jpeg":
      return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case "image/png":
      if (bytes.length < PNG_MAGIC.length) return false;
      for (let i = 0; i < PNG_MAGIC.length; i += 1) {
        if (bytes[i] !== PNG_MAGIC[i]) return false;
      }
      return true;
    case "image/webp":
      return (
        bytes.length >= 12 &&
        bytes[0] === 0x52 && // R
        bytes[1] === 0x49 && // I
        bytes[2] === 0x46 && // F
        bytes[3] === 0x46 && // F
        bytes[8] === 0x57 && // W
        bytes[9] === 0x45 && // E
        bytes[10] === 0x42 && // B
        bytes[11] === 0x50 // P
      );
  }
}

export async function matchesImageMagicBytes(
  file: Pick<Blob, "size" | "slice">,
  declaredMime: SupportedImageMime,
): Promise<boolean> {
  if (file.size <= 0) return false;
  const buffer = await file.slice(0, 12).arrayBuffer();
  return matchesImageHeader(new Uint8Array(buffer), declaredMime);
}
