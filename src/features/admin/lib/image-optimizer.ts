/**
 * Client-side image preparation: validates type and size, then downsizes and
 * re-encodes to WebP so uploads are small and pages load fast. Falls back to
 * the original file when the browser cannot decode or encode it.
 */
export const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export type PreparedImage = { file: File; width: number; height: number; optimized: boolean };

export function imageTypeError(file: File): string | null {
  if (!ACCEPTED_IMAGE_TYPES.includes(file.type as (typeof ACCEPTED_IMAGE_TYPES)[number])) {
    return `"${file.name}" não é JPG, PNG ou WEBP.`;
  }
  if (!file.size) return `"${file.name}" está vazio.`;
  return null;
}

async function decode(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void } | null> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch { /* Fall through to <img>. */ }
  }
  if (typeof Image === "undefined" || typeof URL.createObjectURL !== "function") return null;
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.decoding = "async";
    image.src = url;
    await image.decode();
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    return null;
  }
}

export async function prepareImage(file: File, { maxWidth, quality = 0.86 }: { maxWidth: number; quality?: number }): Promise<PreparedImage> {
  const decoded = await decode(file);
  if (!decoded) return { file, width: 0, height: 0, optimized: false };
  try {
    const scale = Math.min(1, maxWidth / decoded.width);
    const width = Math.round(decoded.width * scale);
    const height = Math.round(decoded.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return { file, width: decoded.width, height: decoded.height, optimized: false };
    context.drawImage(decoded.source, 0, 0, width, height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/webp", quality));
    // Keep the original when WebP is unsupported or not actually smaller.
    if (!blob || blob.type !== "image/webp" || (scale === 1 && blob.size >= file.size)) {
      return { file, width: decoded.width, height: decoded.height, optimized: false };
    }
    const name = `${file.name.replace(/\.[^.]+$/, "") || "imagem"}.webp`;
    return { file: new File([blob], name, { type: "image/webp" }), width, height, optimized: true };
  } finally {
    decoded.close();
  }
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}
