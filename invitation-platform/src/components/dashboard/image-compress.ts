export interface CompressOptions {
  maxDimension?: number;
  quality?: number;
  maxBytes?: number;
}

const DEFAULT_MAX_DIMENSION = 1600;
const DEFAULT_QUALITY = 0.82;
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Gagal membaca file gambar."));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/**
 * Compresses and resizes a browser image File to WebP before uploading to R2.
 * Falls back to smaller quality steps if needed to stay under the 2 MB server limit.
 */
export async function compressImageToWebP(
  file: File,
  options: CompressOptions = {},
): Promise<File> {
  const maxDimension = options.maxDimension ?? DEFAULT_MAX_DIMENSION;
  const initialQuality = options.quality ?? DEFAULT_QUALITY;
  const maxBytes = options.maxBytes ?? MAX_UPLOAD_BYTES;

  const img = await loadImageElement(file);
  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;

  if (!srcWidth || !srcHeight) {
    throw new Error("Dimensi gambar tidak valid.");
  }

  const scale = Math.min(1, maxDimension / Math.max(srcWidth, srcHeight));
  const targetWidth = Math.max(1, Math.round(srcWidth * scale));
  const targetHeight = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    if (file.size <= maxBytes && file.type.startsWith("image/")) {
      return file;
    }
    throw new Error("Browser tidak mendukung pemrosesan gambar Canvas.");
  }

  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const qualitySteps = [initialQuality, 0.7, 0.55];
  let resultBlob: Blob | null = null;

  for (const quality of qualitySteps) {
    const blob = await canvasToBlob(canvas, "image/webp", quality);
    if (!blob) {
      break;
    }
    resultBlob = blob;
    if (blob.size <= maxBytes) {
      break;
    }
  }

  if (!resultBlob || resultBlob.type !== "image/webp") {
    if (file.size <= maxBytes && file.type.startsWith("image/")) {
      return file;
    }
    throw new Error("Gagal mengonversi gambar ke format WebP.");
  }

  if (resultBlob.size > maxBytes) {
    throw new Error(
      "Ukuran gambar setelah kompresi masih melebihi batas 2 MB.",
    );
  }

  const baseName = file.name.replace(/\.[^.]+$/, "") || "image";
  return new File([resultBlob], `${baseName}.webp`, { type: "image/webp" });
}
