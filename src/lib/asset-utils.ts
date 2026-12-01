import { isDemoMode, supabase } from "@/lib/supabase";
import type { CompanyProfileRow, SocialMediaEntry } from "@/types/database.types";

export const PUBLIC_ASSETS_BUCKET = "altcycles-public-assets";

export const DEFAULT_SOCIAL_LINKS: SocialMediaEntry[] = [
  {
    platform: "Instagram",
    username: "@altvira.tech",
    url: "https://instagram.com/altvira.tech",
  },
  {
    platform: "LinkedIn",
    username: "altvira-technology",
    url: "https://linkedin.com/company/altvira-technology",
  },
  {
    platform: "TikTok",
    username: "@altvira.tech",
    url: "https://tiktok.com/@altvira.tech",
  },
];

export const SOCIAL_PLATFORM_OPTIONS = [
  "Instagram",
  "LinkedIn",
  "TikTok",
  "X / Twitter",
  "YouTube",
  "Facebook",
  "GitHub",
  "Website",
] as const;

/**
 * Mengonversi berkas gambar lokal (PNG/JPG/WebP) menjadi PNG/JPG Data URL terkompresi
 * dengan menjaga transparansi (alpha channel) untuk logo, TTD, maupun paraf.
 */
export async function fileToOptimizedDataUrl(
  file: File,
  options: {
    maxWidth?: number;
    maxHeight?: number;
    format?: "png" | "webp" | "jpeg";
    quality?: number;
  } = {},
): Promise<string> {
  if (file.size > 3 * 1024 * 1024) {
    throw new Error("Ukuran berkas gambar maksimal 3 MB.");
  }
  if (!file.type.startsWith("image/")) {
    throw new Error("Berkas harus berupa gambar (PNG, JPG, atau WebP).");
  }

  const maxWidth = options.maxWidth ?? 640;
  const maxHeight = options.maxHeight ?? 320;
  const targetFormat = options.format ?? "png";
  const quality = Math.min(1, Math.max(0.1, options.quality ?? 0.82));

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Gagal memuat berkas gambar."));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxWidth / (img.width || 1), maxHeight / (img.height || 1));
    const width = Math.max(1, Math.round((img.width || 1) * scale));
    const height = Math.max(1, Math.round((img.height || 1) * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas 2D tidak didukung di browser ini.");
    }
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    if (targetFormat === "webp") {
      try {
        const webpUrl = canvas.toDataURL("image/webp", quality);
        if (webpUrl.startsWith("data:image/webp")) {
          return webpUrl;
        }
      } catch {
        // Fallback jika browser lawas tidak mendukung canvas toDataURL WebP
      }
    } else if (targetFormat === "jpeg") {
      return canvas.toDataURL("image/jpeg", quality);
    }

    // Default: simpan sebagai PNG agar transparansi tanda tangan/logo tetap terjaga & kompatibel dengan pdf-lib/docx
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Mengonversi File/Blob gambar menjadi Blob WebP/JPEG/PNG terkompresi via Canvas
 * untuk diunggah ke Supabase Storage tanpa overhead encoding Base64.
 */
export async function fileToOptimizedBlob(
  file: Blob,
  options: {
    maxWidth?: number;
    maxHeight?: number;
    format?: "png" | "webp" | "jpeg";
    quality?: number;
    maxSizeBytes?: number;
  } = {},
): Promise<{ blob: Blob; mimeType: string; ext: string }> {
  const maxBytes = options.maxSizeBytes ?? 5 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error(`Ukuran berkas gambar maksimal ${Math.round(maxBytes / (1024 * 1024))} MB.`);
  }
  if (file.type && !file.type.startsWith("image/")) {
    throw new Error("Berkas harus berupa gambar (PNG, JPG, atau WebP).");
  }

  const maxWidth = options.maxWidth ?? 1280;
  const maxHeight = options.maxHeight ?? 1600;
  const targetFormat = options.format ?? "webp";
  const quality = Math.min(1, Math.max(0.1, options.quality ?? 0.78));

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Gagal memuat berkas gambar."));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxWidth / (img.width || 1), maxHeight / (img.height || 1));
    const width = Math.max(1, Math.round((img.width || 1) * scale));
    const height = Math.max(1, Math.round((img.height || 1) * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas 2D tidak didukung di browser ini.");
    }
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const canvasToBlob = (mime: string, q?: number) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), mime, q));

    if (targetFormat === "webp") {
      const webpBlob = await canvasToBlob("image/webp", quality);
      if (webpBlob && webpBlob.type === "image/webp") {
        return { blob: webpBlob, mimeType: "image/webp", ext: "webp" };
      }
    }
    if (targetFormat === "jpeg") {
      const jpgBlob = await canvasToBlob("image/jpeg", quality);
      if (jpgBlob) {
        return { blob: jpgBlob, mimeType: "image/jpeg", ext: "jpg" };
      }
    }
    const pngBlob = await canvasToBlob("image/png");
    if (!pngBlob) {
      throw new Error("Gagal mengonversi gambar untuk unggahan.");
    }
    return { blob: pngBlob, mimeType: "image/png", ext: "png" };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Mengunggah gambar terkompresi (default WebP) ke bucket publik `altcycles-public-assets`
 * dengan `cacheControl` 1 tahun agar memanfaatkan CDN Cached Egress & cache browser.
 * Fallback otomatis ke Data URL terkompresi jika mode demo atau bucket belum diprovisioning.
 */
export async function uploadPublicImageAsset(
  file: File,
  options: {
    folder: string;
    maxWidth?: number;
    maxHeight?: number;
    format?: "png" | "webp" | "jpeg";
    quality?: number;
  },
): Promise<{ url: string; uploadedToStorage: boolean }> {
  const { blob, mimeType, ext } = await fileToOptimizedBlob(file, {
    maxWidth: options.maxWidth,
    maxHeight: options.maxHeight,
    format: options.format ?? "webp",
    quality: options.quality ?? 0.78,
  });

  if (isDemoMode || !supabase) {
    const dataUrl = await fileToOptimizedDataUrl(file, {
      maxWidth: options.maxWidth,
      maxHeight: options.maxHeight,
      format: options.format ?? "webp",
      quality: options.quality ?? 0.78,
    });
    return { url: dataUrl, uploadedToStorage: false };
  }

  const safeFolder = options.folder.replace(/^\/+|\/+$/g, "") || "misc";
  const rand = Math.random().toString(36).slice(2, 8);
  const filePath = `${safeFolder}/${Date.now()}-${rand}.${ext}`;

  const { error: uploadErr } = await supabase.storage
    .from(PUBLIC_ASSETS_BUCKET)
    .upload(filePath, blob, {
      contentType: mimeType,
      cacheControl: "31536000",
      upsert: false,
    });

  if (uploadErr) {
    console.warn(
      `[asset-utils] Gagal mengunggah ke bucket ${PUBLIC_ASSETS_BUCKET}, fallback ke Data URL:`,
      uploadErr.message,
    );
    const dataUrl = await fileToOptimizedDataUrl(file, {
      maxWidth: options.maxWidth,
      maxHeight: options.maxHeight,
      format: options.format ?? "webp",
      quality: options.quality ?? 0.78,
    });
    return { url: dataUrl, uploadedToStorage: false };
  }

  const { data: pubData } = supabase.storage
    .from(PUBLIC_ASSETS_BUCKET)
    .getPublicUrl(filePath);

  return { url: pubData.publicUrl, uploadedToStorage: true };
}

/**
 * Memigrasikan string Base64 `data:image/...` yang sudah ada di DB menjadi berkas WebP
 * di bucket publik `altcycles-public-assets`.
 */
export async function dataUrlToOptimizedStorageUrl(
  dataUrl: string,
  options: {
    folder: string;
    maxWidth?: number;
    maxHeight?: number;
    format?: "png" | "webp" | "jpeg";
    quality?: number;
  },
): Promise<string> {
  if (!dataUrl.startsWith("data:image/")) {
    return dataUrl;
  }
  if (isDemoMode || !supabase) {
    return dataUrl;
  }

  const res = await fetch(dataUrl);
  const rawBlob = await res.blob();
  const { blob, mimeType, ext } = await fileToOptimizedBlob(rawBlob, {
    maxWidth: options.maxWidth ?? 1280,
    maxHeight: options.maxHeight ?? 1600,
    format: options.format ?? "webp",
    quality: options.quality ?? 0.78,
    maxSizeBytes: 15 * 1024 * 1024,
  });

  const safeFolder = options.folder.replace(/^\/+|\/+$/g, "") || "misc";
  const rand = Math.random().toString(36).slice(2, 8);
  const filePath = `${safeFolder}/${Date.now()}-${rand}.${ext}`;

  const { error: uploadErr } = await supabase.storage
    .from(PUBLIC_ASSETS_BUCKET)
    .upload(filePath, blob, {
      contentType: mimeType,
      cacheControl: "31536000",
      upsert: false,
    });

  if (uploadErr) {
    throw new Error(
      `Gagal mengunggah ke bucket ${PUBLIC_ASSETS_BUCKET}: ${uploadErr.message}. Pastikan migrasi SQL 0027 telah dijalankan di Supabase.`,
    );
  }

  const { data: pubData } = supabase.storage
    .from(PUBLIC_ASSETS_BUCKET)
    .getPublicUrl(filePath);

  return pubData.publicUrl;
}

/**
 * Menghapus berkas lama di bucket publik `altcycles-public-assets` jika URL berasal dari bucket tersebut
 * (mencegah penumpukan orphaned files di Storage saat gambar diganti/dihapus).
 */
export async function deletePublicImageAssetIfOwned(
  url: string | null | undefined,
): Promise<void> {
  if (!url || isDemoMode || !supabase) return;
  const marker = `/storage/v1/object/public/${PUBLIC_ASSETS_BUCKET}/`;
  const idx = url.indexOf(marker);
  if (idx === -1) return;
  const relativePath = decodeURIComponent(
    url.slice(idx + marker.length).split("?")[0] ?? "",
  );
  if (!relativePath) return;
  try {
    await supabase.storage.from(PUBLIC_ASSETS_BUCKET).remove([relativePath]);
  } catch {
    // Non-blocking cleanup
  }
}

export interface DecodedImageAsset {
  bytes: Uint8Array;
  format: "png" | "jpg";
  width?: number;
  height?: number;
}

function detectImageFormat(bytes: Uint8Array, mimeHint?: string): "png" | "jpg" | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpg";
  }
  if (mimeHint?.includes("png")) return "png";
  if (mimeHint?.includes("jpeg") || mimeHint?.includes("jpg")) return "jpg";
  return null;
}

/**
 * Menguraikan Data URL atau mengambil URL gambar menjadi Uint8Array PNG/JPG untuk PDF & Word.
 */
export async function decodeImageBytes(
  source: string | null | undefined,
): Promise<DecodedImageAsset | null> {
  if (!source || !source.trim()) return null;
  const trimmed = source.trim();

  try {
    if (trimmed.startsWith("data:image/")) {
      const commaIdx = trimmed.indexOf(",");
      if (commaIdx === -1) return null;
      const meta = trimmed.slice(0, commaIdx).toLowerCase();
      const base64 = trimmed.slice(commaIdx + 1);
      const bin = atob(base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      const format = detectImageFormat(bytes, meta);
      if (format) {
        return { bytes, format };
      }
      // Konversi WebP/format lain melalui canvas ke PNG
      return await convertImageUrlViaCanvas(trimmed);
    }

    const res = await fetch(trimmed);
    if (!res.ok) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    const format = detectImageFormat(buf, res.headers.get("content-type") ?? undefined);
    if (format) {
      return { bytes: buf, format };
    }
    return await convertImageUrlViaCanvas(trimmed);
  } catch {
    return null;
  }
}

async function convertImageUrlViaCanvas(url: string): Promise<DecodedImageAsset | null> {
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = "anonymous";
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Gagal memuat gambar."));
      el.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.width || 120;
    canvas.height = img.height || 60;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0);
    const pngDataUrl = canvas.toDataURL("image/png");
    const base64 = pngDataUrl.split(",")[1] ?? "";
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return { bytes, format: "png", width: canvas.width, height: canvas.height };
  } catch {
    return null;
  }
}

export function getNormalizedSocialLinks(
  company?: Partial<CompanyProfileRow> | null,
): SocialMediaEntry[] {
  const raw = Array.isArray(company?.social_links_json)
    ? company!.social_links_json
    : [];
  if (raw.length === 0) {
    return DEFAULT_SOCIAL_LINKS.map((d) => ({ ...d }));
  }
  return raw.map((item, idx) => {
    const fallback = DEFAULT_SOCIAL_LINKS[idx] ?? {
      platform: "Instagram",
      username: "",
      url: "",
    };
    return {
      platform: item?.platform?.trim() || fallback.platform,
      username: item?.username?.trim() ?? "",
      url: item?.url?.trim() ?? fallback.url ?? "",
    };
  });
}

export function getFooterSocialEntries(
  company?: Partial<CompanyProfileRow> | null,
): SocialMediaEntry[] {
  return getNormalizedSocialLinks(company).filter(
    (s) => s.username.trim().length > 0,
  );
}

/**
 * Merender ikon vektor sosial media ke byte PNG transparan 36x36 secara sinkron
 * untuk disematkan langsung di footer PDF (`pdf-lib`) & Word (`docx`).
 */
export function renderSocialIconPngBytes(
  platform: string,
  colorHex = "#0B43C8",
): Uint8Array | null {
  try {
    const size = 36;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.clearRect(0, 0, size, size);
    ctx.strokeStyle = colorHex;
    ctx.fillStyle = colorHex;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 2.6;

    const s = size / 24;
    ctx.scale(s, s);

    const key = platform.toLowerCase();
    if (key.includes("instagram")) {
      ctx.beginPath();
      ctx.roundRect(2.5, 2.5, 19, 19, 5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(12, 12, 4.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(17.2, 6.8, 1.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (key.includes("linkedin")) {
      ctx.beginPath();
      ctx.roundRect(2.5, 2.5, 19, 19, 4);
      ctx.stroke();
      ctx.font = "bold 12.5px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("in", 12, 12.8);
    } else if (key.includes("tiktok")) {
      ctx.beginPath();
      ctx.arc(9.5, 15.5, 3.8, 0.3 * Math.PI, 2.1 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(13.2, 15.5);
      ctx.lineTo(13.2, 4.5);
      ctx.quadraticCurveTo(14.2, 8.8, 18.5, 9.2);
      ctx.stroke();
    } else if (key.includes("x") || key.includes("twitter")) {
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(4.5, 4);
      ctx.lineTo(19.5, 20);
      ctx.moveTo(19.5, 4);
      ctx.lineTo(4.5, 20);
      ctx.stroke();
    } else if (key.includes("youtube")) {
      ctx.beginPath();
      ctx.roundRect(2, 4.5, 20, 15, 4);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(10, 8.5);
      ctx.lineTo(16, 12);
      ctx.lineTo(10, 15.5);
      ctx.closePath();
      ctx.fill();
    } else if (key.includes("facebook")) {
      ctx.beginPath();
      ctx.roundRect(2.5, 2.5, 19, 19, 5);
      ctx.stroke();
      ctx.font = "bold 15px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("f", 12.3, 13.2);
    } else if (key.includes("github")) {
      ctx.beginPath();
      ctx.arc(12, 12, 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = "bold 10px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("</>", 12, 12.6);
    } else {
      // Website / Globe
      ctx.beginPath();
      ctx.arc(12, 12, 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(12, 12, 4.2, 9, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(3, 12);
      ctx.lineTo(21, 12);
      ctx.stroke();
    }

    const dataUrl = canvas.toDataURL("image/png");
    const base64 = dataUrl.split(",")[1] ?? "";
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

