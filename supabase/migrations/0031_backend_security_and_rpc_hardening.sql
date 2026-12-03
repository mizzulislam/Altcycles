-- =============================================================================
-- Altcycles — Migrasi 0031: Pengamanan Backend, Perbaikan RPC, Index & Export Log
-- Tujuan:
--   1. Memperbaiki bug perbandingan enum `doc_type_code = text` pada
--      `reset_doc_sequence_counters`.
--   2. Memperbaiki `admin_delete_user` agar membersihkan FK metadata sebelum
--      menghapus `profiles`, menyamarkan PII (`npwp`, `bank_account_number`)
--      di `audit_logs`, dan mencegah kegagalan constraint FK.
--   3. Menegakkan least-privilege `REVOKE EXECUTE ... FROM PUBLIC, anon` pada
--      seluruh fungsi RPC sensitif.
--   4. Mengizinkan format `'CSV'` pada `public.export_logs`.
--   5. Menambahkan index tunggal `idx_attachments_entity_id` untuk efisiensi hapus.
-- =============================================================================

-- 1. Perbaiki reset_doc_sequence_counters (cast p_doc_type::public.doc_type_code)
CREATE OR REPLACE FUNCTION public.reset_doc_sequence_counters(p_doc_type text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_role public.user_role;
  v_caller_roles public.user_role[];
  v_deleted_count int;
BEGIN
  SELECT role, roles INTO v_caller_role, v_caller_roles
  FROM public.profiles
  WHERE id = auth.uid() AND is_active = true;

  IF v_caller_role IS DISTINCT FROM 'super_admin'
     AND NOT ('super_admin' = ANY(COALESCE(v_caller_roles, ARRAY[]::public.user_role[]))) THEN
    RAISE EXCEPTION 'Akses ditolak: Hanya Super Admin yang berhak mereset urutan penomoran dokumen.';
  END IF;

  IF p_doc_type IS NOT NULL AND p_doc_type <> '' THEN
    DELETE FROM public.doc_sequence_counters
    WHERE doc_type = p_doc_type::public.doc_type_code;
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
  ELSE
    DELETE FROM public.doc_sequence_counters;
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
  END IF;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_name, entity_id, old_data, new_data)
  VALUES (
    auth.uid(),
    COALESCE(v_caller_role, 'super_admin'),
    'DELETE',
    'doc_sequence_counters',
    COALESCE(p_doc_type, 'ALL'),
    jsonb_build_object('event', 'RESET_DOC_SEQUENCE_COUNTERS', 'target', COALESCE(p_doc_type, 'ALL'), 'rows_deleted', v_deleted_count),
    jsonb_build_object('status', 'RESET_TO_INITIAL')
  );

  RETURN jsonb_build_object(
    'success', true,
    'deleted_count', v_deleted_count,
    'message', CASE
      WHEN p_doc_type IS NOT NULL AND p_doc_type <> '' THEN 'Urutan penomoran untuk dokumen ' || p_doc_type || ' berhasil di-reset ke status awal (Belum dipakai).'
      ELSE 'Seluruh urutan penomoran dokumen berhasil di-reset ke status awal (Belum dipakai).'
    END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reset_doc_sequence_counters(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reset_doc_sequence_counters(text) TO authenticated, service_role;

-- 2. Perbaiki admin_delete_user (pembersihan FK metadata + masking PII di audit_logs)
CREATE OR REPLACE FUNCTION public.admin_delete_user(
  p_target_user_id UUID,
  p_deletion_reason TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_role public.user_role;
  v_caller_roles public.user_role[];
  v_target_profile public.profiles%ROWTYPE;
  v_sa_count INT;
  v_tx_count INT;
  v_masked_old_data jsonb;
BEGIN
  SELECT role, roles INTO v_caller_role, v_caller_roles
  FROM public.profiles
  WHERE id = auth.uid() AND is_active = true;

  IF v_caller_role IS DISTINCT FROM 'super_admin'
     AND NOT ('super_admin' = ANY(COALESCE(v_caller_roles, ARRAY[]::public.user_role[]))) THEN
    RAISE EXCEPTION 'Akses ditolak: Hanya Super Admin yang berhak menghapus akun pengguna.';
  END IF;

  IF auth.uid() = p_target_user_id THEN
    RAISE EXCEPTION 'Anda tidak dapat menghapus akun Anda sendiri.';
  END IF;

  SELECT * INTO v_target_profile FROM public.profiles WHERE id = p_target_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pengguna yang akan dihapus tidak ditemukan.';
  END IF;

  IF 'super_admin' = ANY(COALESCE(v_target_profile.roles, ARRAY[]::public.user_role[]))
     OR v_target_profile.role = 'super_admin' THEN
    SELECT count(*) INTO v_sa_count
    FROM public.profiles
    WHERE ('super_admin' = ANY(roles) OR role = 'super_admin')
      AND is_active = true
      AND id <> p_target_user_id;

    IF v_sa_count = 0 THEN
      RAISE EXCEPTION 'Tidak dapat menghapus Super Admin terakhir pada sistem.';
    END IF;
  END IF;

  -- Cek keterikatan transaksi keuangan agar tidak melanggar integritas akuntansi
  SELECT count(*) INTO v_tx_count FROM public.payment_requests
  WHERE requester_id = p_target_user_id OR approved_by = p_target_user_id OR disbursed_by = p_target_user_id;
  IF v_tx_count > 0 THEN
    RAISE EXCEPTION 'Pengguna memiliki riwayat pengajuan pembayaran dan tidak dapat dihapus permanen. Gunakan fitur Nonaktifkan.';
  END IF;

  SELECT count(*) INTO v_tx_count FROM public.journals
  WHERE created_by = p_target_user_id OR posted_by = p_target_user_id;
  IF v_tx_count > 0 THEN
    RAISE EXCEPTION 'Pengguna tercatat dalam jurnal akuntansi dan tidak dapat dihapus permanen. Gunakan fitur Nonaktifkan.';
  END IF;

  SELECT count(*) INTO v_tx_count FROM public.project_members WHERE user_id = p_target_user_id;
  IF v_tx_count > 0 THEN
    RAISE EXCEPTION 'Pengguna masih terdaftar dalam proyek aktif. Hapus penugasan proyek terlebih dahulu atau pilih Nonaktifkan.';
  END IF;

  -- Bersihkan referensi metadata non-transaksi
  UPDATE public.profiles SET created_by = NULL WHERE created_by = p_target_user_id;
  UPDATE public.company_profile SET updated_by = NULL WHERE updated_by = p_target_user_id;
  UPDATE public.doc_sequences SET updated_by = NULL WHERE updated_by = p_target_user_id;
  UPDATE public.doc_templates SET updated_by = NULL WHERE updated_by = p_target_user_id;
  DELETE FROM public.export_logs WHERE user_id = p_target_user_id;
  DELETE FROM public.notifications WHERE user_id = p_target_user_id;

  -- Samarkan PII sebelum dicatat ke audit_logs
  v_masked_old_data := to_jsonb(v_target_profile);
  IF v_target_profile.npwp IS NOT NULL THEN
    v_masked_old_data := jsonb_set(v_masked_old_data, '{npwp}', to_jsonb('***' || right(v_target_profile.npwp, 4)));
  END IF;
  IF v_target_profile.bank_account_number IS NOT NULL THEN
    v_masked_old_data := jsonb_set(v_masked_old_data, '{bank_account_number}', to_jsonb('***' || right(v_target_profile.bank_account_number, 4)));
  END IF;

  DELETE FROM public.profiles WHERE id = p_target_user_id;
  DELETE FROM auth.users WHERE id = p_target_user_id;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_name, entity_id, old_data, new_data)
  VALUES (
    auth.uid(),
    COALESCE(v_caller_role, 'super_admin'),
    'DELETE',
    'profiles',
    p_target_user_id::text,
    v_masked_old_data,
    jsonb_build_object('deletion_reason', p_deletion_reason)
  );

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_user(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_user(UUID, TEXT) TO authenticated, service_role;

-- 3. Tegakkan least-privilege EXECUTE pada RPC lain
REVOKE ALL ON FUNCTION public.update_my_profile(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_profile(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.purge_sandbox_test_data() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.purge_sandbox_test_data() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.set_all_doc_sequences_reset_period(TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_all_doc_sequences_reset_period(TEXT, BOOLEAN) TO authenticated, service_role;

-- 4. Izinkan format 'CSV' di export_logs
DO $$
DECLARE
  v_cname text;
BEGIN
  SELECT conname INTO v_cname
  FROM pg_constraint
  WHERE conrelid = 'public.export_logs'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) ILIKE '%format%';
  IF v_cname IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.export_logs DROP CONSTRAINT %I', v_cname);
  END IF;
END $$;

ALTER TABLE public.export_logs
  ADD CONSTRAINT export_logs_format_check CHECK (format IN ('PDF', 'EXCEL', 'CSV'));

-- 5. Index tunggal untuk penghapusan attachments berdasarkan entity_id
CREATE INDEX IF NOT EXISTS idx_attachments_entity_id
  ON public.attachments (entity_id);
