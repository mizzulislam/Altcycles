import { formatCompactRupiah, formatRupiah } from "@/lib/formatters";
import type { PdfChartAttachment } from "./pdf-types";

/** Helper konversi canvas ke Uint8Array PNG */
function canvasToPngBytes(canvas: HTMLCanvasElement): Uint8Array | null {
  try {
    const dataUrl = canvas.toDataURL("image/png");
    const base64 = dataUrl.split(",")[1];
    if (!base64) return null;
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

// =============================================================================
// 1. RENDER GRAFIK PORTAL ANGGOTA TIM
// =============================================================================

export interface UserDashboardChartData {
  userMonthlyData: Array<{
    label: string;
    values: {
      poTotal: number;
      reqTotal: number;
      paidTotal: number;
    };
  }>;
  claimStatusSlices: Array<{
    label: string;
    value: number;
    count: number;
  }>;
  sharingSlices: Array<{
    label: string;
    value: number;
  }>;
  totalMyShare: number;
  language?: "id" | "en";
}

export async function renderUserDashboardChartsToPng(
  data: UserDashboardChartData,
): Promise<PdfChartAttachment[]> {
  if (typeof document === "undefined" || !document.createElement) {
    return [];
  }

  const isEn = data.language === "en";
  const attachments: PdfChartAttachment[] = [];

  try {
    // 1. Grafik Tren Aktivitas PO & Pengajuan Pembayaran (Bar Chart)
    const png1 = renderUserActivityBarChart(data.userMonthlyData, isEn);
    if (png1) {
      attachments.push({
        title: isEn
          ? "PO & Payment Request Activities"
          : "Aktivitas PO & Pengajuan Pembayaran",
        subtitle: isEn
          ? "Monthly comparison of PO procurement, total claims submitted, and disbursed funds"
          : "Perbandingan tren bulanan pengadaan PO, total pengajuan klaim, dan realisasi pencairan dana",
        imageBytes: png1,
      });
    }

    // 2. Grafik Komposisi Status Klaim Pengajuan Pembayaran (Donut Chart)
    const png2 = renderUserClaimsCompositionChart(data.claimStatusSlices, isEn);
    if (png2) {
      attachments.push({
        title: isEn
          ? "Payment Request Status Composition"
          : "Komposisi Status Pengajuan Pembayaran",
        subtitle: isEn
          ? "Proportion of claims disbursed, waiting for admin approval, and revision requests"
          : "Distribusi proporsi pengajuan yang telah cair, menunggu persetujuan, serta revisi",
        imageBytes: png2,
      });
    }

    // 3. Grafik Distribusi Hak Bagi Hasil per Proyek (Bar / Card Chart)
    const png3 = renderUserSharingDistributionChart(
      data.sharingSlices,
      data.totalMyShare,
      isEn,
    );
    if (png3) {
      attachments.push({
        title: isEn
          ? "Profit Sharing Allocation by Project"
          : "Distribusi Hak Bagi Hasil per Proyek",
        subtitle: isEn
          ? "Cumulative breakdown of net profit sharing earned across assigned projects"
          : "Rincian perolehan hak bagi hasil bersih pada proyek aktif yang ditugaskan",
        imageBytes: png3,
      });
    }
  } catch (err) {
    console.warn("Gagal merender grafik dasbor user ke PNG:", err);
  }

  return attachments;
}

function renderUserActivityBarChart(
  series: UserDashboardChartData["userMonthlyData"],
  isEn: boolean,
): Uint8Array | null {
  const width = 748;
  const height = 340;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);

  ctx.font = "bold 15px sans-serif";
  ctx.fillStyle = "#0f172a";
  ctx.fillText(
    isEn ? "PO & Payment Request Activities" : "Aktivitas PO & Pengajuan Pembayaran",
    20,
    26,
  );

  ctx.font = "11px sans-serif";
  ctx.fillStyle = "#64748b";
  ctx.fillText(
    isEn
      ? "Monthly comparison of procurement and claims (IDR)"
      : "Perbandingan pengadaan PO dan pengajuan dana bulanan (IDR)",
    20,
    44,
  );

  const legends = [
    { label: isEn ? "PO Purchase" : "PO Pembelian", color: "#0B43C8" },
    { label: isEn ? "Requested" : "Diajukan", color: "#f59e0b" },
    { label: isEn ? "Disbursed" : "Dicairkan", color: "#10b981" },
  ];
  let legendX = width - 280;
  for (const leg of legends) {
    ctx.fillStyle = leg.color;
    ctx.fillRect(legendX, 22, 10, 10);
    ctx.fillStyle = "#334155";
    ctx.font = "11px sans-serif";
    ctx.fillText(leg.label, legendX + 14, 31);
    legendX += 85;
  }

  ctx.strokeStyle = "#f1f5f9";
  ctx.beginPath();
  ctx.moveTo(20, 56);
  ctx.lineTo(width - 20, 56);
  ctx.stroke();

  const plotLeft = 65;
  const plotRight = width - 25;
  const plotTop = 75;
  const plotBottom = height - 42;
  const plotWidth = plotRight - plotLeft;
  const plotHeight = plotBottom - plotTop;

  let maxVal = 100000;
  for (const s of series) {
    if (s.values.poTotal > maxVal) maxVal = s.values.poTotal;
    if (s.values.reqTotal > maxVal) maxVal = s.values.reqTotal;
    if (s.values.paidTotal > maxVal) maxVal = s.values.paidTotal;
  }
  maxVal = Math.ceil(maxVal / 1000000) * 1000000;
  if (maxVal === 0) maxVal = 5000000;

  const steps = 4;
  ctx.font = "10px sans-serif";
  ctx.textAlign = "right";
  ctx.fillStyle = "#94a3b8";

  for (let i = 0; i <= steps; i++) {
    const val = (maxVal / steps) * i;
    const y = plotBottom - (i / steps) * plotHeight;
    ctx.strokeStyle = "#f1f5f9";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plotLeft, y);
    ctx.lineTo(plotRight, y);
    ctx.stroke();

    ctx.fillText(formatCompactRupiah(val), plotLeft - 8, y + 3);
  }

  const items = series.length > 0 ? series : [{ label: "Bulan Berjalan", values: { poTotal: 0, reqTotal: 0, paidTotal: 0 } }];
  const groupWidth = plotWidth / items.length;
  const barWidth = Math.min(22, (groupWidth * 0.65) / 3);
  const gap = 3;

  items.forEach((s, idx) => {
    const groupCenterX = plotLeft + idx * groupWidth + groupWidth / 2;
    const xBase = groupCenterX - (barWidth * 3 + gap * 2) / 2;

    const values = [
      { val: Math.max(0, s.values.poTotal), color: "#0B43C8" },
      { val: Math.max(0, s.values.reqTotal), color: "#f59e0b" },
      { val: Math.max(0, s.values.paidTotal), color: "#10b981" },
    ];

    values.forEach((v, bIdx) => {
      const bH = (v.val / maxVal) * plotHeight;
      const bX = xBase + bIdx * (barWidth + gap);
      const bY = plotBottom - bH;

      ctx.fillStyle = v.color;
      const radius = 3;
      ctx.beginPath();
      ctx.moveTo(bX, plotBottom);
      ctx.lineTo(bX, bY + radius);
      ctx.quadraticCurveTo(bX, bY, bX + radius, bY);
      ctx.lineTo(bX + barWidth - radius, bY);
      ctx.quadraticCurveTo(bX + barWidth, bY, bX + barWidth, bY + radius);
      ctx.lineTo(bX + barWidth, plotBottom);
      ctx.closePath();
      ctx.fill();
    });

    ctx.font = "10px sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#64748b";
    ctx.fillText(s.label, groupCenterX, height - 18);
  });

  return canvasToPngBytes(canvas);
}

function renderUserClaimsCompositionChart(
  slices: UserDashboardChartData["claimStatusSlices"],
  isEn: boolean,
): Uint8Array | null {
  const width = 748;
  const height = 340;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);

  ctx.font = "bold 15px sans-serif";
  ctx.fillStyle = "#0f172a";
  ctx.fillText(
    isEn ? "Payment Request Status Composition" : "Komposisi Status Pengajuan Pembayaran",
    20,
    26,
  );

  ctx.font = "11px sans-serif";
  ctx.fillStyle = "#64748b";
  ctx.fillText(
    isEn
      ? "Proportion of claims by verification & payment status"
      : "Proporsi pengajuan pembayaran berdasarkan status verifikasi & pencairan",
    20,
    44,
  );

  ctx.strokeStyle = "#f1f5f9";
  ctx.beginPath();
  ctx.moveTo(20, 56);
  ctx.lineTo(width - 20, 56);
  ctx.stroke();

  const total = slices.reduce((s, it) => s + Math.max(0, it.value), 0);
  const centerX = 200;
  const centerY = 195;
  const outerR = 95;
  const innerR = 55;

  const colors = ["#10b981", "#f59e0b", "#0ea5e9", "#f43f5e"];

  if (total === 0) {
    ctx.beginPath();
    ctx.arc(centerX, centerY, outerR, 0, Math.PI * 2);
    ctx.arc(centerX, centerY, innerR, Math.PI * 2, 0, true);
    ctx.fillStyle = "#f1f5f9";
    ctx.fill();

    ctx.textAlign = "center";
    ctx.font = "12px sans-serif";
    ctx.fillStyle = "#94a3b8";
    ctx.fillText("Belum Ada Klaim", centerX, centerY + 4);
  } else {
    let startAngle = -Math.PI / 2;
    slices.forEach((s, idx) => {
      const val = Math.max(0, s.value);
      if (val === 0) return;
      const angle = (val / total) * (Math.PI * 2);
      const endAngle = startAngle + angle;

      ctx.beginPath();
      ctx.arc(centerX, centerY, outerR, startAngle, endAngle);
      ctx.arc(centerX, centerY, innerR, endAngle, startAngle, true);
      ctx.closePath();
      ctx.fillStyle = colors[idx % colors.length]!;
      ctx.fill();

      startAngle = endAngle;
    });

    ctx.textAlign = "center";
    ctx.font = "bold 15px sans-serif";
    ctx.fillStyle = "#0f172a";
    ctx.fillText(formatCompactRupiah(total), centerX, centerY - 2);
    ctx.font = "10px sans-serif";
    ctx.fillStyle = "#64748b";
    ctx.fillText("Total Pengajuan", centerX, centerY + 14);
  }

  // Legend List di sisi kanan
  const legendX = 390;
  let legendY = 90;

  slices.forEach((s, idx) => {
    const val = Math.max(0, s.value);
    const pct = total > 0 ? Math.round((val / total) * 100) : 0;
    const color = colors[idx % colors.length]!;

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(legendX + 6, legendY + 6, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.textAlign = "left";
    ctx.font = "bold 12px sans-serif";
    ctx.fillStyle = "#1e293b";
    ctx.fillText(s.label, legendX + 22, legendY + 10);

    ctx.font = "11px sans-serif";
    ctx.fillStyle = "#64748b";
    ctx.fillText(`${formatRupiah(val)} (${s.count} Pengajuan) — ${pct}%`, legendX + 22, legendY + 28);

    ctx.fillStyle = "#f1f5f9";
    ctx.fillRect(legendX + 22, legendY + 36, 300, 6);
    ctx.fillStyle = color;
    ctx.fillRect(legendX + 22, legendY + 36, Math.max(2, (pct / 100) * 300), 6);

    legendY += 56;
  });

  return canvasToPngBytes(canvas);
}

function renderUserSharingDistributionChart(
  slices: UserDashboardChartData["sharingSlices"],
  totalShare: number,
  isEn: boolean,
): Uint8Array | null {
  const width = 748;
  const height = 340;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);

  ctx.font = "bold 15px sans-serif";
  ctx.fillStyle = "#0f172a";
  ctx.fillText(
    isEn ? "Profit Sharing Allocation by Project" : "Distribusi Hak Bagi Hasil per Proyek",
    20,
    26,
  );

  ctx.font = "11px sans-serif";
  ctx.fillStyle = "#64748b";
  ctx.fillText(
    isEn
      ? "Net profit distribution breakdown earned across projects"
      : "Rincian alokasi bagi hasil bersih yang diterima dari proyek aktif",
    20,
    44,
  );

  ctx.strokeStyle = "#f1f5f9";
  ctx.beginPath();
  ctx.moveTo(20, 56);
  ctx.lineTo(width - 20, 56);
  ctx.stroke();

  // Total Summary Banner
  ctx.fillStyle = "#f8fafc";
  ctx.strokeStyle = "#e2e8f0";
  ctx.fillRect(20, 70, width - 40, 50);
  ctx.strokeRect(20, 70, width - 40, 50);

  ctx.textAlign = "left";
  ctx.font = "11px sans-serif";
  ctx.fillStyle = "#64748b";
  ctx.fillText("Total Akumulasi Hak Bagi Hasil Anda:", 36, 92);

  ctx.font = "bold 16px sans-serif";
  ctx.fillStyle = "#10b981";
  ctx.fillText(formatRupiah(totalShare), 36, 110);

  // Bars or Cards per project
  const colors = ["#10b981", "#0B43C8", "#8b5cf6", "#f59e0b", "#0ea5e9"];
  const items = slices.length > 0 ? slices.slice(0, 4) : [{ label: "Belum Ada Alokasi Bagi Hasil", value: 0 }];
  const boxTop = 138;
  const boxW = (width - 40 - (items.length - 1) * 12) / items.length;
  const boxH = 175;

  items.forEach((it, idx) => {
    const x = 20 + idx * (boxW + 12);
    const color = colors[idx % colors.length]!;

    ctx.fillStyle = "#f8fafc";
    ctx.strokeStyle = "#e2e8f0";
    ctx.fillRect(x, boxTop, boxW, boxH);
    ctx.strokeRect(x, boxTop, boxW, boxH);

    ctx.fillStyle = color;
    ctx.fillRect(x, boxTop, boxW, 4);

    ctx.beginPath();
    ctx.arc(x + 16, boxTop + 24, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.textAlign = "left";
    ctx.font = "bold 12px sans-serif";
    ctx.fillStyle = "#1e293b";
    const labelTrunc = it.label.length > 24 ? `${it.label.slice(0, 22)}...` : it.label;
    ctx.fillText(labelTrunc, x + 26, boxTop + 28);

    ctx.font = "bold 15px sans-serif";
    ctx.fillStyle = it.value > 0 ? "#0f172a" : "#64748b";
    ctx.fillText(formatRupiah(it.value), x + 16, boxTop + 65);

    const pct = totalShare > 0 ? Math.round((it.value / totalShare) * 100) : 0;
    ctx.font = "11px sans-serif";
    ctx.fillStyle = "#94a3b8";
    ctx.fillText(`Porsi: ${pct}%`, x + 16, boxTop + 88);

    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(x + 16, boxTop + 98, boxW - 32, 6);
    ctx.fillStyle = color;
    ctx.fillRect(x + 16, boxTop + 98, Math.max(2, (pct / 100) * (boxW - 32)), 6);

    ctx.font = "10px sans-serif";
    ctx.fillStyle = "#64748b";
    ctx.fillText(it.value > 0 ? "Status: Dialokasikan" : "Status: Nihil", x + 16, boxTop + 130);
  });

  return canvasToPngBytes(canvas);
}

// =============================================================================
// 2. RENDER GRAFIK PORTAL SUPER ADMIN
// =============================================================================

export interface SuperAdminDashboardChartData {
  auditDailyData: Array<{
    label: string;
    values: { insert: number; update: number; delete: number };
  }>;
  auditEntityData: Array<{
    label: string;
    values: { insert: number; update: number; delete: number };
  }>;
  totalInserts: number;
  totalUpdates: number;
  totalDeletes: number;
  roleCompositionSlices: Array<{ label: string; value: number }>;
  coaCompositionSlices: Array<{ label: string; value: number }>;
  language?: "id" | "en";
}

export async function renderSuperAdminDashboardChartsToPng(
  data: SuperAdminDashboardChartData,
): Promise<PdfChartAttachment[]> {
  if (typeof document === "undefined" || !document.createElement) {
    return [];
  }

  const isEn = data.language === "en";
  const attachments: PdfChartAttachment[] = [];

  try {
    // 1. Grafik Aktivitas Audit & Perubahan Data (Bar Chart)
    const png1 = renderSuperAdminAuditBarChart(data.auditDailyData, isEn);
    if (png1) {
      attachments.push({
        title: isEn
          ? "System Audit & Data Modification Activity"
          : "Aktivitas Audit & Perubahan Data Sistem",
        subtitle: isEn
          ? "Daily frequency of insert, update, and delete operations recorded across modules"
          : "Frekuensi operasi tambah, ubah, dan hapus data per hari yang terekam pada audit trail",
        imageBytes: png1,
      });
    }

    // 2. Grafik Komposisi Bagan Akun Keuangan (Donut Chart)
    const png2 = renderSuperAdminCoaChart(data.coaCompositionSlices, isEn);
    if (png2) {
      attachments.push({
        title: isEn
          ? "Chart of Accounts (COA) Structure"
          : "Struktur Komposisi Bagan Akun (COA)",
        subtitle: isEn
          ? "Breakdown of master accounts by category (Asset, Liability, Equity, Revenue, Expense)"
          : "Distribusi master akun keuangan berdasarkan klasifikasi Aset, Liabilitas, Ekuitas, Pendapatan, dan Beban",
        imageBytes: png2,
      });
    }

    // 3. Grafik Distribusi Peran Akses Pengguna (Donut Chart)
    const png3 = renderSuperAdminRolesChart(data.roleCompositionSlices, isEn);
    if (png3) {
      attachments.push({
        title: isEn
          ? "Internal User Role Composition"
          : "Komposisi Peran Pengguna Internal",
        subtitle: isEn
          ? "Distribution of verified user credentials assigned across privilege tiers"
          : "Sebaran akun pengguna aktif terverifikasi pada peran Super Admin, Admin/Bendahara, dan Anggota Tim",
        imageBytes: png3,
      });
    }
  } catch (err) {
    console.warn("Gagal merender grafik dasbor super admin ke PNG:", err);
  }

  return attachments;
}

function renderSuperAdminAuditBarChart(
  series: SuperAdminDashboardChartData["auditDailyData"],
  isEn: boolean,
): Uint8Array | null {
  const width = 748;
  const height = 340;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);

  ctx.font = "bold 15px sans-serif";
  ctx.fillStyle = "#0f172a";
  ctx.fillText(
    isEn ? "Audit Activity Trends (Daily Operations)" : "Tren Aktivitas Audit (Operasi Harian)",
    20,
    26,
  );

  ctx.font = "11px sans-serif";
  ctx.fillStyle = "#64748b";
  ctx.fillText(
    isEn
      ? "Daily count of Insert, Update, and Delete operations"
      : "Jumlah operasi Tambah (Insert), Ubah (Update), dan Hapus (Delete) harian",
    20,
    44,
  );

  const legends = [
    { label: "Insert", color: "#10b981" },
    { label: "Update", color: "#0B43C8" },
    { label: "Delete", color: "#f43f5e" },
  ];
  let legendX = width - 260;
  for (const leg of legends) {
    ctx.fillStyle = leg.color;
    ctx.fillRect(legendX, 22, 10, 10);
    ctx.fillStyle = "#334155";
    ctx.font = "11px sans-serif";
    ctx.fillText(leg.label, legendX + 14, 31);
    legendX += 80;
  }

  ctx.strokeStyle = "#f1f5f9";
  ctx.beginPath();
  ctx.moveTo(20, 56);
  ctx.lineTo(width - 20, 56);
  ctx.stroke();

  const plotLeft = 55;
  const plotRight = width - 25;
  const plotTop = 75;
  const plotBottom = height - 42;
  const plotWidth = plotRight - plotLeft;
  const plotHeight = plotBottom - plotTop;

  let maxVal = 10;
  for (const s of series) {
    if (s.values.insert > maxVal) maxVal = s.values.insert;
    if (s.values.update > maxVal) maxVal = s.values.update;
    if (s.values.delete > maxVal) maxVal = s.values.delete;
  }
  maxVal = Math.ceil(maxVal / 5) * 5;

  const steps = 4;
  ctx.font = "10px sans-serif";
  ctx.textAlign = "right";
  ctx.fillStyle = "#94a3b8";

  for (let i = 0; i <= steps; i++) {
    const val = Math.round((maxVal / steps) * i);
    const y = plotBottom - (i / steps) * plotHeight;
    ctx.strokeStyle = "#f1f5f9";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plotLeft, y);
    ctx.lineTo(plotRight, y);
    ctx.stroke();

    ctx.fillText(String(val), plotLeft - 8, y + 3);
  }

  const items = series.length > 0 ? series : [{ label: "Hari Ini", values: { insert: 0, update: 0, delete: 0 } }];
  const groupWidth = plotWidth / items.length;
  const barWidth = Math.min(22, (groupWidth * 0.65) / 3);
  const gap = 3;

  items.forEach((s, idx) => {
    const groupCenterX = plotLeft + idx * groupWidth + groupWidth / 2;
    const xBase = groupCenterX - (barWidth * 3 + gap * 2) / 2;

    const values = [
      { val: s.values.insert, color: "#10b981" },
      { val: s.values.update, color: "#0B43C8" },
      { val: s.values.delete, color: "#f43f5e" },
    ];

    values.forEach((v, bIdx) => {
      const bH = (v.val / maxVal) * plotHeight;
      const bX = xBase + bIdx * (barWidth + gap);
      const bY = plotBottom - bH;

      ctx.fillStyle = v.color;
      const radius = 3;
      ctx.beginPath();
      ctx.moveTo(bX, plotBottom);
      ctx.lineTo(bX, bY + radius);
      ctx.quadraticCurveTo(bX, bY, bX + radius, bY);
      ctx.lineTo(bX + barWidth - radius, bY);
      ctx.quadraticCurveTo(bX + barWidth, bY, bX + barWidth, bY + radius);
      ctx.lineTo(bX + barWidth, plotBottom);
      ctx.closePath();
      ctx.fill();
    });

    ctx.font = "10px sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#64748b";
    ctx.fillText(s.label, groupCenterX, height - 18);
  });

  return canvasToPngBytes(canvas);
}

function renderSuperAdminCoaChart(
  slices: SuperAdminDashboardChartData["coaCompositionSlices"],
  isEn: boolean,
): Uint8Array | null {
  const width = 748;
  const height = 340;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);

  ctx.font = "bold 15px sans-serif";
  ctx.fillStyle = "#0f172a";
  ctx.fillText(
    isEn ? "Chart of Accounts Structure (COA)" : "Struktur Komposisi Bagan Akun (COA)",
    20,
    26,
  );

  ctx.font = "11px sans-serif";
  ctx.fillStyle = "#64748b";
  ctx.fillText(
    isEn
      ? "Account distribution across PSAK / IFRS standard types"
      : "Distribusi akun keuangan berdasarkan klasifikasi tipe PSAK/IFRS",
    20,
    44,
  );

  ctx.strokeStyle = "#f1f5f9";
  ctx.beginPath();
  ctx.moveTo(20, 56);
  ctx.lineTo(width - 20, 56);
  ctx.stroke();

  const total = slices.reduce((s, it) => s + it.value, 0);
  const centerX = 200;
  const centerY = 195;
  const outerR = 95;
  const innerR = 55;

  const colors = ["#0B43C8", "#f59e0b", "#8b5cf6", "#10b981", "#f43f5e"];

  if (total === 0) {
    ctx.beginPath();
    ctx.arc(centerX, centerY, outerR, 0, Math.PI * 2);
    ctx.arc(centerX, centerY, innerR, Math.PI * 2, 0, true);
    ctx.fillStyle = "#f1f5f9";
    ctx.fill();

    ctx.textAlign = "center";
    ctx.font = "12px sans-serif";
    ctx.fillStyle = "#94a3b8";
    ctx.fillText("Belum Ada Akun", centerX, centerY + 4);
  } else {
    let startAngle = -Math.PI / 2;
    slices.forEach((s, idx) => {
      if (s.value === 0) return;
      const angle = (s.value / total) * (Math.PI * 2);
      const endAngle = startAngle + angle;

      ctx.beginPath();
      ctx.arc(centerX, centerY, outerR, startAngle, endAngle);
      ctx.arc(centerX, centerY, innerR, endAngle, startAngle, true);
      ctx.closePath();
      ctx.fillStyle = colors[idx % colors.length]!;
      ctx.fill();

      startAngle = endAngle;
    });

    ctx.textAlign = "center";
    ctx.font = "bold 18px sans-serif";
    ctx.fillStyle = "#0f172a";
    ctx.fillText(`${total}`, centerX, centerY - 2);
    ctx.font = "10px sans-serif";
    ctx.fillStyle = "#64748b";
    ctx.fillText("Total Akun", centerX, centerY + 14);
  }

  const legendX = 390;
  let legendY = 80;

  slices.forEach((s, idx) => {
    const pct = total > 0 ? Math.round((s.value / total) * 100) : 0;
    const color = colors[idx % colors.length]!;

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(legendX + 6, legendY + 6, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.textAlign = "left";
    ctx.font = "bold 12px sans-serif";
    ctx.fillStyle = "#1e293b";
    ctx.fillText(s.label, legendX + 22, legendY + 10);

    ctx.font = "11px sans-serif";
    ctx.fillStyle = "#64748b";
    ctx.fillText(`${s.value} Akun — ${pct}%`, legendX + 22, legendY + 28);

    ctx.fillStyle = "#f1f5f9";
    ctx.fillRect(legendX + 22, legendY + 34, 300, 6);
    ctx.fillStyle = color;
    ctx.fillRect(legendX + 22, legendY + 34, Math.max(2, (pct / 100) * 300), 6);

    legendY += 48;
  });

  return canvasToPngBytes(canvas);
}

function renderSuperAdminRolesChart(
  slices: SuperAdminDashboardChartData["roleCompositionSlices"],
  isEn: boolean,
): Uint8Array | null {
  const width = 748;
  const height = 340;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);

  ctx.font = "bold 15px sans-serif";
  ctx.fillStyle = "#0f172a";
  ctx.fillText(
    isEn ? "Internal User Role Composition" : "Komposisi Peran Pengguna Internal",
    20,
    26,
  );

  ctx.font = "11px sans-serif";
  ctx.fillStyle = "#64748b";
  ctx.fillText(
    isEn
      ? "User account breakdown by system permission role"
      : "Rincian proporsi akun pengguna berdasarkan hak akses sistem",
    20,
    44,
  );

  ctx.strokeStyle = "#f1f5f9";
  ctx.beginPath();
  ctx.moveTo(20, 56);
  ctx.lineTo(width - 20, 56);
  ctx.stroke();

  const total = slices.reduce((s, it) => s + it.value, 0);
  const centerX = 200;
  const centerY = 195;
  const outerR = 95;
  const innerR = 55;

  const colors = ["#8b5cf6", "#0B43C8", "#10b981"];

  if (total === 0) {
    ctx.beginPath();
    ctx.arc(centerX, centerY, outerR, 0, Math.PI * 2);
    ctx.arc(centerX, centerY, innerR, Math.PI * 2, 0, true);
    ctx.fillStyle = "#f1f5f9";
    ctx.fill();

    ctx.textAlign = "center";
    ctx.font = "12px sans-serif";
    ctx.fillStyle = "#94a3b8";
    ctx.fillText("Belum Ada User", centerX, centerY + 4);
  } else {
    let startAngle = -Math.PI / 2;
    slices.forEach((s, idx) => {
      if (s.value === 0) return;
      const angle = (s.value / total) * (Math.PI * 2);
      const endAngle = startAngle + angle;

      ctx.beginPath();
      ctx.arc(centerX, centerY, outerR, startAngle, endAngle);
      ctx.arc(centerX, centerY, innerR, endAngle, startAngle, true);
      ctx.closePath();
      ctx.fillStyle = colors[idx % colors.length]!;
      ctx.fill();

      startAngle = endAngle;
    });

    ctx.textAlign = "center";
    ctx.font = "bold 18px sans-serif";
    ctx.fillStyle = "#0f172a";
    ctx.fillText(`${total}`, centerX, centerY - 2);
    ctx.font = "10px sans-serif";
    ctx.fillStyle = "#64748b";
    ctx.fillText("Total Pengguna", centerX, centerY + 14);
  }

  const legendX = 390;
  let legendY = 95;

  slices.forEach((s, idx) => {
    const pct = total > 0 ? Math.round((s.value / total) * 100) : 0;
    const color = colors[idx % colors.length]!;

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(legendX + 6, legendY + 6, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.textAlign = "left";
    ctx.font = "bold 12px sans-serif";
    ctx.fillStyle = "#1e293b";
    ctx.fillText(s.label, legendX + 22, legendY + 10);

    ctx.font = "11px sans-serif";
    ctx.fillStyle = "#64748b";
    ctx.fillText(`${s.value} Pengguna — ${pct}%`, legendX + 22, legendY + 28);

    ctx.fillStyle = "#f1f5f9";
    ctx.fillRect(legendX + 22, legendY + 36, 300, 6);
    ctx.fillStyle = color;
    ctx.fillRect(legendX + 22, legendY + 36, Math.max(2, (pct / 100) * 300), 6);

    legendY += 58;
  });

  return canvasToPngBytes(canvas);
}
