-- =============================================================================
-- Migration 0028: Sinkronisasi Otomatis Urutan Kode Proyek (PRJ) Saat Hapus
-- Proyek & Perlindungan Anti-Bentrok Kode Duplikat pada next_doc_number
-- =============================================================================

-- 1. Fungsi sinkronisasi counter PRJ setiap kali proyek dihapus
CREATE OR REPLACE FUNCTION public.sync_project_sequence_on_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seq public.doc_sequences%ROWTYPE;
  v_ref_date DATE;
  v_year TEXT;
  v_month TEXT;
  v_period_key TEXT;
  v_prefix TEXT;
  v_max_num INT := 0;
  v_rec RECORD;
  v_tail TEXT;
  v_parsed INT;
BEGIN
  SELECT * INTO v_seq
  FROM public.doc_sequences
  WHERE doc_type = 'PRJ';

  IF NOT FOUND THEN
    RETURN OLD;
  END IF;

  v_ref_date := COALESCE(OLD.created_at::DATE, CURRENT_DATE);
  v_year := to_char(v_ref_date, 'YYYY');
  v_month := to_char(v_ref_date, 'MM');

  IF v_seq.reset_period = 'monthly' THEN
    v_period_key := v_year || '-' || v_month;
  ELSIF v_seq.reset_period = 'yearly' THEN
    v_period_key := v_year;
  ELSE
    v_period_key := 'GLOBAL';
  END IF;

  -- Hitung prefix sebelum placeholder {{urut}}
  v_prefix := split_part(
    replace(replace(v_seq.prefix_pattern, '{{tahun}}', v_year), '{{bulan}}', v_month),
    '{{urut}}',
    1
  );

  -- Cari nomor urut tertinggi dari proyek yang masih tersisa untuk prefix tersebut
  FOR v_rec IN
    SELECT code FROM public.projects
    WHERE code LIKE (v_prefix || '%')
  LOOP
    v_tail := substring(v_rec.code FROM (length(v_prefix) + 1));
    IF v_tail ~ '^[0-9]+$' THEN
      v_parsed := v_tail::INT;
      IF v_parsed > v_max_num THEN
        v_max_num := v_parsed;
      END IF;
    END IF;
  END LOOP;

  IF v_max_num = 0 THEN
    DELETE FROM public.doc_sequence_counters
    WHERE doc_type = 'PRJ' AND period_key = v_period_key;
  ELSE
    INSERT INTO public.doc_sequence_counters (doc_type, period_key, last_number, updated_at)
    VALUES ('PRJ', v_period_key, v_max_num, now())
    ON CONFLICT (doc_type, period_key)
    DO UPDATE SET
      last_number = EXCLUDED.last_number,
      updated_at = now();
  END IF;

  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_project_sequence_on_delete ON public.projects;
CREATE TRIGGER trg_sync_project_sequence_on_delete
AFTER DELETE ON public.projects
FOR EACH ROW EXECUTE FUNCTION public.sync_project_sequence_on_delete();

-- 2. Perkuat next_doc_number agar otomatis melompati kode yang sudah ada di tabel
--    (mencegah error "kode sudah digunakan" ketika urutan pernah direset di Super Admin)
CREATE OR REPLACE FUNCTION public.next_doc_number(
  p_doc_type public.doc_type_code,
  p_doc_date DATE DEFAULT CURRENT_DATE
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seq public.doc_sequences%ROWTYPE;
  v_year TEXT := to_char(p_doc_date, 'YYYY');
  v_month TEXT := to_char(p_doc_date, 'MM');
  v_period_key TEXT;
  v_next INT;
  v_formatted TEXT;
  v_exists BOOLEAN := false;
  v_guard INT := 0;
BEGIN
  IF NOT public.is_active_user() AND current_user NOT IN ('postgres', 'service_role') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya pengguna aktif yang dapat menerbitkan nomor dokumen.';
  END IF;

  SELECT * INTO v_seq
  FROM public.doc_sequences
  WHERE doc_type = p_doc_type;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Konfigurasi penomoran untuk tipe dokumen % belum diatur.', p_doc_type;
  END IF;

  IF v_seq.reset_period = 'monthly' THEN
    v_period_key := v_year || '-' || v_month;
  ELSIF v_seq.reset_period = 'yearly' THEN
    v_period_key := v_year;
  ELSE
    v_period_key := 'GLOBAL';
  END IF;

  LOOP
    v_guard := v_guard + 1;
    IF v_guard > 200 THEN
      RAISE EXCEPTION 'Gagal menentukan nomor dokumen unik untuk % setelah 200 percobaan.', p_doc_type;
    END IF;

    INSERT INTO public.doc_sequence_counters (doc_type, period_key, last_number, updated_at)
    VALUES (p_doc_type, v_period_key, 1, now())
    ON CONFLICT (doc_type, period_key)
    DO UPDATE SET
      last_number = public.doc_sequence_counters.last_number + 1,
      updated_at = now()
    RETURNING last_number INTO v_next;

    v_formatted := v_seq.prefix_pattern;
    v_formatted := replace(v_formatted, '{{tahun}}', v_year);
    v_formatted := replace(v_formatted, '{{bulan}}', v_month);
    v_formatted := replace(v_formatted, '{{urut}}', lpad(v_next::TEXT, v_seq.padding_digits, '0'));

    -- Cek apakah nomor sudah digunakan pada tabel target
    v_exists := false;
    IF p_doc_type = 'PRJ' THEN
      SELECT EXISTS(SELECT 1 FROM public.projects WHERE code = v_formatted) INTO v_exists;
    ELSIF p_doc_type = 'PO' THEN
      SELECT EXISTS(SELECT 1 FROM public.purchase_orders WHERE po_number = v_formatted) INTO v_exists;
    ELSIF p_doc_type = 'PA' THEN
      SELECT EXISTS(SELECT 1 FROM public.payment_requests WHERE request_number = v_formatted) INTO v_exists;
    ELSIF p_doc_type = 'INV' THEN
      SELECT EXISTS(SELECT 1 FROM public.sales_invoices WHERE invoice_number = v_formatted) INTO v_exists;
    ELSIF p_doc_type = 'JRN' THEN
      SELECT EXISTS(SELECT 1 FROM public.journals WHERE journal_number = v_formatted) INTO v_exists;
    END IF;

    EXIT WHEN NOT v_exists;
  END LOOP;

  RETURN v_formatted;
END;
$$;
