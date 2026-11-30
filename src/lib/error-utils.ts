/**
 * Helper terpusat untuk menerjemahkan error mentah database, Supabase, network,
 * maupun constraint check menjadi pesan toast yang ramah, informatif, dan relevan bagi pengguna.
 */
export function formatFriendlyErrorMessage(
  err: unknown,
  fallbackMessage = "Terjadi kesalahan saat memproses data.",
): string {
  if (!err) return fallbackMessage;

  const rawMessage =
    typeof err === "string"
      ? err
      : err instanceof Error
        ? err.message
        : typeof (err as { message?: unknown }).message === "string"
          ? ((err as { message: string }).message)
          : String(err);

  const clean = rawMessage.trim();

  // 1. Constraint check: amount_check / nominal <= 0
  if (/violates check constraint.*amount_check/i.test(clean) || /amount.*violates.*check/i.test(clean)) {
    return "Nominal harus lebih besar dari Rp0. Mohon periksa kembali input nominal.";
  }

  // 2. Constraint check: SOD (Segregation of Duties)
  if (/chk_payment_sod/i.test(clean) || /pemisahan tugas/i.test(clean)) {
    return "Pelanggaran pemisahan tugas: Pemohon pengajuan tidak boleh menyetujui pengajuannya sendiri.";
  }

  // 3. Constraint check: rejection reason
  if (/chk_payment_rejection_reason/i.test(clean)) {
    return "Alasan penolakan wajib diisi minimal 3 karakter.";
  }

  // 4. Foreign key constraint / data berelasi
  if (/violates foreign key constraint/i.test(clean) || /code.*23503/i.test(clean)) {
    return "Data ini tidak dapat dihapus atau diubah karena masih digunakan oleh transaksi atau dokumen lain.";
  }

  // 5. Unique constraint (duplikasi kode, nomor invoice, dsb.)
  if (/violates unique constraint/i.test(clean) || /duplicate key/i.test(clean) || /code.*23505/i.test(clean)) {
    if (/code/i.test(clean)) {
      return "Kode sudah digunakan oleh data lain. Mohon gunakan kode yang berbeda.";
    }
    if (/email/i.test(clean)) {
      return "Alamat email ini sudah terdaftar di sistem. Mohon gunakan email lain.";
    }
    if (/number/i.test(clean)) {
      return "Nomor dokumen sudah digunakan. Mohon perbarui penomoran dokumen.";
    }
    return "Data dengan identitas tersebut sudah ada di sistem. Mohon periksa kembali.";
  }

  // 6. UUID syntax error
  if (/invalid input syntax for type uuid/i.test(clean)) {
    return "Data referensi tidak valid atau belum dipilih. Mohon lengkapi pilihan formulir.";
  }

  // 7. RLS / Row Level Security / Permission denied
  if (/violates row-level security policy/i.test(clean) || /permission denied/i.test(clean)) {
    return "Anda tidak memiliki izin akses yang cukup untuk melakukan tindakan ini.";
  }

  // 8. Not null constraint
  if (/violates not-null constraint/i.test(clean) || /null value in column/i.test(clean)) {
    const colMatch = clean.match(/column "([^"]+)"/i);
    const colName = colMatch ? colMatch[1] : "wajib";
    return `Field '${colName}' wajib diisi dan tidak boleh dibiarkan kosong.`;
  }

  // 9. Storage / File quota & network errors
  if (/failed to fetch/i.test(clean) || /network error/i.test(clean)) {
    return "Koneksi ke server terputus atau tidak stabil. Mohon periksa koneksi internet Anda.";
  }

  if (/payload too large/i.test(clean) || /entity too large/i.test(clean)) {
    return "Ukuran berkas yang diunggah melebihi batas maksimal.";
  }

  // Jika pesan sudah berupa kalimat bahasa Indonesia yang rapi (dimulai huruf kapital tanpa tanda error Postgres)
  if (!clean.includes("violates") && !clean.includes("relation \"") && !clean.includes("PostgrestError")) {
    return clean;
  }

  return fallbackMessage;
}
