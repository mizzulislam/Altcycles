import { PDFDocument } from "pdf-lib";
import { decodeImageBytes } from "@/lib/asset-utils";

/**
 * Menggabungkan berkas lampiran (gambar JPG/PNG atau dokumen PDF) ke halaman berikutnya
 * dari dokumen PDF utama. Lampiran disematkan murni sebagai halaman penuh tanpa header/footer template.
 */
export async function mergeAttachmentsToPdf(
  mainPdfBytes: Uint8Array,
  attachmentUrls: Array<{ url: string; mimeType?: string; name: string }>,
): Promise<Uint8Array> {
  if (attachmentUrls.length === 0) return mainPdfBytes;

  try {
    const mergedDoc = await PDFDocument.load(mainPdfBytes);

    for (const att of attachmentUrls) {
      if (!att.url) continue;

      // Cek apakah lampiran berupa PDF
      const isPdf =
        att.mimeType?.toLowerCase().includes("pdf") ||
        att.name.toLowerCase().endsWith(".pdf");

      if (isPdf) {
        try {
          const res = await fetch(att.url);
          if (res.ok) {
            const attPdfBytes = new Uint8Array(await res.arrayBuffer());
            const srcDoc = await PDFDocument.load(attPdfBytes);
            const copiedPages = await mergedDoc.copyPages(srcDoc, srcDoc.getPageIndices());
            for (const page of copiedPages) {
              mergedDoc.addPage(page);
            }
          }
        } catch (err) {
          console.warn(`Gagal menggabungkan lampiran PDF ${att.name}:`, err);
        }
      } else {
        // Lampiran berupa Gambar (JPG / PNG / WebP dsb.)
        try {
          const decoded = await decodeImageBytes(att.url);
          if (decoded) {
            const img =
              decoded.format === "png"
                ? await mergedDoc.embedPng(decoded.bytes)
                : await mergedDoc.embedJpg(decoded.bytes);

            // Standar halaman A4 Portrait: 595.28 x 841.89 pt
            const pageWidth = 595.28;
            const pageHeight = 841.89;
            const margin = 20;
            const maxAvailableWidth = pageWidth - margin * 2;
            const maxAvailableHeight = pageHeight - margin * 2;

            // Hitung skala proporsional agar gambar muat utuh di halaman
            const scale = Math.min(
              maxAvailableWidth / img.width,
              maxAvailableHeight / img.height,
              1, // jika gambar lebih kecil dari halaman, batasi perbesaran atau pertahankan
            );
            const renderWidth = img.width * scale;
            const renderHeight = img.height * scale;

            // Posisi tengah (centered) di halaman A4
            const x = (pageWidth - renderWidth) / 2;
            const y = (pageHeight - renderHeight) / 2;

            const newPage = mergedDoc.addPage([pageWidth, pageHeight]);
            newPage.drawImage(img, {
              x,
              y,
              width: renderWidth,
              height: renderHeight,
            });
          }
        } catch (err) {
          console.warn(`Gagal menggabungkan lampiran gambar ${att.name}:`, err);
        }
      }
    }

    return await mergedDoc.save();
  } catch (err) {
    console.warn("Gagal melakukan merge lampiran ke PDF, mengembalikan dokumen utama:", err);
    return mainPdfBytes;
  }
}
