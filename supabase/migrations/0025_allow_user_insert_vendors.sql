-- =============================================================================
-- Migrasi 0025: Izinkan Anggota Tim Menambahkan Vendor Baru & Hapus Draft/Submitted Payment Request
-- Memungkinkan pengguna dengan peran 'user' menambahkan entri vendor baru
-- saat mengajukan persetujuan pembayaran di portal anggota tim, serta membatalkan/menghapus
-- pengajuan pembayaran berstatus draft atau submitted (menunggu persetujuan).
-- =============================================================================

DROP POLICY IF EXISTS vendors_insert_user ON public.vendors;
CREATE POLICY vendors_insert_user ON public.vendors
FOR INSERT TO authenticated
WITH CHECK (
  public.is_active_user() AND (
    public.current_user_role() IN ('admin', 'super_admin', 'user')
  )
);

-- Perbarui trigger guard payment_requests agar mengizinkan penghapusan status 'draft' dan 'submitted'
CREATE OR REPLACE FUNCTION public.enforce_payment_request_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status NOT IN ('draft', 'submitted') THEN
      RAISE EXCEPTION 'Pengajuan pembayaran % yang sudah disetujui atau dicairkan tidak dapat dihapus.', OLD.request_number;
    END IF;
    RETURN OLD;
  END IF;

  IF NEW.status IN ('approved', 'rejected') AND NEW.approver_id = NEW.requester_id THEN
    RAISE EXCEPTION 'Pelanggaran pemisahan tugas: pengaju tidak boleh menyetujui atau menolak pengajuannya sendiri (BR-4).';
  END IF;

  RETURN NEW;
END;
$$;

-- Perbarui policy payment_requests_delete_draft agar mendukung status draft dan submitted
DROP POLICY IF EXISTS payment_requests_delete_draft ON public.payment_requests;
CREATE POLICY payment_requests_delete_draft ON public.payment_requests
FOR DELETE TO authenticated
USING (
  (public.current_user_role() IN ('admin', 'super_admin') OR requester_id = auth.uid())
  AND status IN ('draft', 'submitted')
);

