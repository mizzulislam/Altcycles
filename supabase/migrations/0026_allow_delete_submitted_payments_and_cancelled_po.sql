-- =============================================================================
-- Migration 0026: Izinkan Penghapusan Payment Request (Draft/Submitted/Rejected),
-- Purchase Order (Draft/Cancelled), dan RPC Purge Data Sandbox / Testing.
-- =============================================================================

-- 1. Perbarui trigger proteksi payment_requests
-- Izinkan penghapusan untuk status draft, submitted (menunggu persetujuan), dan rejected (ditolak).
-- Status approved dan paid tetap dilarang keras dihapus karena sudah disetujui / dicairkan.
CREATE OR REPLACE FUNCTION public.enforce_payment_request_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status IN ('approved', 'paid') THEN
      RAISE EXCEPTION 'Pengajuan pembayaran % yang sudah disetujui/dicairkan tidak dapat dihapus.', OLD.request_number;
    END IF;
    RETURN OLD;
  END IF;

  IF NEW.status IN ('approved', 'rejected') AND NEW.approver_id = NEW.requester_id THEN
    RAISE EXCEPTION 'Pelanggaran pemisahan tugas: pengaju tidak boleh menyetujui atau menolak pengajuannya sendiri (BR-4).';
  END IF;

  RETURN NEW;
END;
$$;

-- 2. Perbarui Kebijakan RLS DELETE pada payment_requests
DROP POLICY IF EXISTS payment_requests_delete_draft ON public.payment_requests;
DROP POLICY IF EXISTS payment_requests_delete_policy ON public.payment_requests;
CREATE POLICY payment_requests_delete_policy ON public.payment_requests
FOR DELETE TO authenticated
USING (
  (public.current_user_role() IN ('admin', 'super_admin') OR requester_id = auth.uid())
  AND status IN ('draft', 'submitted', 'rejected')
);

-- 3. Tambahkan Kebijakan RLS DELETE pada tabel attachments
DROP POLICY IF EXISTS attachments_delete_internal ON public.attachments;
CREATE POLICY attachments_delete_internal ON public.attachments
FOR DELETE TO authenticated
USING (
  public.is_active_user()
  AND (
    public.current_user_role() IN ('admin', 'super_admin')
    OR uploaded_by = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.payment_requests pr
      WHERE pr.id = attachments.entity_id AND pr.requester_id = auth.uid()
    )
  )
);

-- 4. Perbarui Trigger proteksi purchase_orders
-- Izinkan penghapusan untuk status draft dan cancelled (dibatalkan).
-- PO yang aktif (issued) atau selesai (completed) tetap dilarang dihapus (wajib dibatalkan dulu).
CREATE OR REPLACE FUNCTION public.enforce_po_immutability()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status IN ('issued', 'completed') THEN
      RAISE EXCEPTION 'PO % yang sudah aktif atau selesai tidak dapat dihapus; gunakan pembatalan dokumen terlebih dahulu (BR-7).', OLD.po_number;
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status IN ('completed', 'cancelled') THEN
    RAISE EXCEPTION 'PO % berstatus % sudah terkunci dan tidak dapat diubah lagi (BR-7).', OLD.po_number, OLD.status;
  END IF;

  IF OLD.status = 'issued' THEN
    IF NEW.vendor_id IS DISTINCT FROM OLD.vendor_id
       OR NEW.project_id IS DISTINCT FROM OLD.project_id
       OR NEW.po_date IS DISTINCT FROM OLD.po_date
       OR NEW.subtotal IS DISTINCT FROM OLD.subtotal
       OR NEW.tax_amount IS DISTINCT FROM OLD.tax_amount
       OR NEW.total_amount IS DISTINCT FROM OLD.total_amount THEN
      RAISE EXCEPTION 'PO % yang sudah diterbitkan tidak dapat diubah rincian nilainya; batalkan lalu terbitkan PO baru (BR-7).', OLD.po_number;
    END IF;
    IF NEW.status = 'draft' THEN
      RAISE EXCEPTION 'PO yang sudah diterbitkan tidak dapat dikembalikan menjadi Draft.';
    END IF;
  END IF;

  IF NEW.status = 'issued' AND OLD.status = 'draft' THEN
    NEW.issued_at := COALESCE(NEW.issued_at, now());
  ELSIF NEW.status = 'cancelled' AND OLD.status <> 'cancelled' THEN
    NEW.cancelled_at := COALESCE(NEW.cancelled_at, now());
  END IF;

  RETURN NEW;
END;
$$;

-- Perbarui fungsi enforce_po_items_draft_only agar mengizinkan penghapusan items saat PO cancelled
CREATE OR REPLACE FUNCTION public.enforce_po_items_draft_only()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_po_id UUID;
  v_status public.po_status;
BEGIN
  v_po_id := COALESCE(NEW.po_id, OLD.po_id);
  SELECT status INTO v_status FROM public.purchase_orders WHERE id = v_po_id;
  -- Bila v_status IS NULL, berarti purchase_orders sudah dihapus oleh CASCADE DELETE
  IF v_status IS NOT NULL AND v_status NOT IN ('draft', 'cancelled') THEN
    RAISE EXCEPTION 'Rincian item PO hanya dapat ditambah, diubah, atau dihapus saat PO berstatus Draft atau Dibatalkan.';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

-- 5. Perbarui Kebijakan RLS DELETE pada purchase_orders
DROP POLICY IF EXISTS po_delete_draft_policy ON public.purchase_orders;
DROP POLICY IF EXISTS po_delete_policy ON public.purchase_orders;
CREATE POLICY po_delete_policy ON public.purchase_orders
FOR DELETE TO authenticated
USING (
  status IN ('draft', 'cancelled')
  AND (public.current_user_role() IN ('admin', 'super_admin') OR created_by = auth.uid())
);

-- 6. RPC Pembersihan Data Pengujian Sandbox / Mode Testing (1-Click Purge)
CREATE OR REPLACE FUNCTION public.purge_sandbox_test_data()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_pa_count INT := 0;
  v_po_count INT := 0;
  v_counter_count INT := 0;
  v_pa_ids UUID[];
  v_po_ids UUID[];
BEGIN
  -- Validasi peran eksekutor
  v_role := public.current_user_role();
  IF v_role <> 'super_admin' THEN
    RAISE EXCEPTION 'Akses ditolak: Hanya Super Admin yang berhak membersihkan data pengujian sistem.';
  END IF;

  -- 1. Hapus payment_requests pengujian (draft, submitted, rejected) berserta lampirannya
  SELECT array_agg(id) INTO v_pa_ids
  FROM public.payment_requests
  WHERE status IN ('draft', 'submitted', 'rejected');

  IF v_pa_ids IS NOT NULL AND array_length(v_pa_ids, 1) > 0 THEN
    v_pa_count := array_length(v_pa_ids, 1);
    DELETE FROM public.attachments WHERE entity_id = ANY(v_pa_ids);
    DELETE FROM public.payment_requests WHERE id = ANY(v_pa_ids);
  END IF;

  -- 2. Hapus purchase_orders pengujian (draft, cancelled) beserta itemnya
  SELECT array_agg(id) INTO v_po_ids
  FROM public.purchase_orders
  WHERE status IN ('draft', 'cancelled');

  IF v_po_ids IS NOT NULL AND array_length(v_po_ids, 1) > 0 THEN
    v_po_count := array_length(v_po_ids, 1);
    DELETE FROM public.po_items WHERE po_id = ANY(v_po_ids);
    DELETE FROM public.purchase_orders WHERE id = ANY(v_po_ids);
  END IF;

  -- 3. Reset seluruh pencacah nomor urut dokumen
  SELECT count(*) INTO v_counter_count FROM public.doc_sequence_counters;
  DELETE FROM public.doc_sequence_counters;

  -- 4. Catat Jejak Audit
  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_name, entity_id, new_data)
  VALUES (
    auth.uid(),
    v_role,
    'PURGE_TEST_DATA',
    'system_sandbox',
    'all',
    jsonb_build_object(
      'deleted_payment_requests', v_pa_count,
      'deleted_purchase_orders', v_po_count,
      'reset_counters', v_counter_count
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'deleted_payment_requests', v_pa_count,
    'deleted_purchase_orders', v_po_count,
    'reset_counters', v_counter_count
  );
END;
$$;
