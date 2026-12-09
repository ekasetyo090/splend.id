export const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_AUDIO_BYTES = 5 * 1024 * 1024; // 5 MB
export const DEFAULT_MAX_PHOTOS = 10;

export type AllowedImageMime = "image/webp" | "image/jpeg" | "image/png";
export type AllowedAudioMime = "audio/mpeg";
export type AllowedMediaMime = AllowedImageMime | AllowedAudioMime;
export type MediaAssetType = "image" | "audio";
export type MediaExtension = "webp" | "jpg" | "png" | "mp3";

export interface ValidatedMediaFile {
  mimeType: AllowedMediaMime;
  assetType: MediaAssetType;
  extension: MediaExtension;
  sizeBytes: number;
}

export type MediaValidationResult =
  | { ok: true; data: ValidatedMediaFile }
  | { ok: false; status: number; code: string; message: string };

const MIME_TO_INFO: Record<
  AllowedMediaMime,
  { assetType: MediaAssetType; extension: MediaExtension; maxBytes: number }
> = {
  "image/webp": { assetType: "image", extension: "webp", maxBytes: MAX_IMAGE_BYTES },
  "image/jpeg": { assetType: "image", extension: "jpg", maxBytes: MAX_IMAGE_BYTES },
  "image/png": { assetType: "image", extension: "png", maxBytes: MAX_IMAGE_BYTES },
  "audio/mpeg": { assetType: "audio", extension: "mp3", maxBytes: MAX_AUDIO_BYTES },
};

const VALID_R2_KEY_REGEX =
  /^invitations\/[a-zA-Z0-9-]{1,64}\/[a-zA-Z0-9-]{1,64}\.(webp|jpg|png|mp3)$/;

/**
 * Inspects file magic bytes to determine the true media MIME type.
 * Returns null if the byte signature does not match WebP, JPEG, PNG, or MP3.
 */
export function detectMagicBytesMime(bytes: Uint8Array): AllowedMediaMime | null {
  // WebP: "RIFF" (0..3) + "WEBP" (8..11)
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  // JPEG: FF D8 FF
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "image/jpeg";
  }

  // MP3 with ID3v2 header: "ID3"
  if (
    bytes.length >= 3 &&
    bytes[0] === 0x49 &&
    bytes[1] === 0x44 &&
    bytes[2] === 0x33
  ) {
    return "audio/mpeg";
  }

  // Raw MPEG Audio frame sync: 11 set bits (FF E0 mask), valid version (!= 01), valid layer (!= 00)
  if (
    bytes.length >= 4 &&
    bytes[0] === 0xff &&
    (bytes[1] & 0xe0) === 0xe0 &&
    (bytes[1] & 0x18) !== 0x08 &&
    (bytes[1] & 0x06) !== 0x00
  ) {
    return "audio/mpeg";
  }

  return null;
}

function normalizeDeclaredMime(declaredType: string | undefined): string {
  const clean = (declaredType ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  if (clean === "audio/mp3") {
    return "audio/mpeg";
  }
  if (clean === "image/jpg") {
    return "image/jpeg";
  }
  return clean;
}

/**
 * Validates file buffer against magic bytes, declared MIME (if provided), and size limits.
 */
export function validateMediaBuffer(
  bytes: Uint8Array,
  declaredMime?: string,
): MediaValidationResult {
  if (bytes.byteLength === 0) {
    return {
      ok: false,
      status: 400,
      code: "EMPTY_FILE",
      message: "File media tidak boleh kosong.",
    };
  }

  const detectedMime = detectMagicBytesMime(bytes);
  if (!detectedMime) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_FILE_TYPE",
      message:
        "Format file tidak valid atau tidak didukung. Hanya menerima WebP, JPEG, PNG, dan MP3.",
    };
  }

  const normalizedDeclared = normalizeDeclaredMime(declaredMime);
  if (
    normalizedDeclared &&
    normalizedDeclared !== "application/octet-stream" &&
    normalizedDeclared !== detectedMime
  ) {
    return {
      ok: false,
      status: 400,
      code: "MIME_MISMATCH",
      message: "Tipe konten file tidak sesuai dengan isi file sebenarnya.",
    };
  }

  const info = MIME_TO_INFO[detectedMime];
  if (bytes.byteLength > info.maxBytes) {
    const limitMb = info.maxBytes / (1024 * 1024);
    return {
      ok: false,
      status: 413,
      code: "FILE_TOO_LARGE",
      message: `Ukuran file melebihi batas maksimum (${limitMb} MB).`,
    };
  }

  return {
    ok: true,
    data: {
      mimeType: detectedMime,
      assetType: info.assetType,
      extension: info.extension,
      sizeBytes: bytes.byteLength,
    },
  };
}

/**
 * Generates an unpredictable R2 object key; never uses user-supplied filenames.
 */
export function generateMediaR2Key(
  invitationId: string,
  extension: MediaExtension,
): string {
  return `invitations/${invitationId}/${crypto.randomUUID()}.${extension}`;
}

export function isValidMediaR2Key(key: string): boolean {
  return VALID_R2_KEY_REGEX.test(key);
}
