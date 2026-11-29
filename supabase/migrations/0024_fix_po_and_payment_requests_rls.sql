-- =============================================================================
-- Migrasi 0024: Perbaikan Kebijakan RLS PO, Payment Requests, & Project Members
-- Mengizinkan peran super_admin dan admin untuk membuat, melihat, serta
-- memperbarui Purchase Order, Pengajuan Pembayaran, dan Anggota Proyek.
-- Memastikan fungsi is_project_member mengenali hak akses admin/super_admin.
-- =============================================================================

-- 1. Perbarui fungsi is_project_member agar mengizinkan:
--    - Peran admin & super_admin (selalu berhak akses proyek)
--    - Pengguna yang terdaftar sebagai anggota di project_members
CREATE OR REPLACE FUNCTION public.is_project_member(p_project_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_active_user() AND (
    public.current_user_role() IN ('admin', 'super_admin')
    OR (
      p_project_id IS NOT NULL AND EXISTS (
        SELECT 1
        FROM public.project_members pm
        WHERE pm.project_id = p_project_id
          AND pm.user_id = auth.uid()
      )
    )
  );
$$;

-- 2. Izinkan super_admin & admin mengelola projects dan project_members
DROP POLICY IF EXISTS projects_manage_admin ON public.projects;
CREATE POLICY projects_manage_admin ON public.projects
FOR ALL TO authenticated
USING (public.current_user_role() IN ('admin', 'super_admin'))
WITH CHECK (public.current_user_role() IN ('admin', 'super_admin'));

DROP POLICY IF EXISTS project_members_manage_admin ON public.project_members;
CREATE POLICY project_members_manage_admin ON public.project_members
FOR ALL TO authenticated
USING (public.current_user_role() IN ('admin', 'super_admin'))
WITH CHECK (public.current_user_role() IN ('admin', 'super_admin'));

-- 3. Perbarui Kebijakan RLS pada tabel purchase_orders
DROP POLICY IF EXISTS po_select_policy ON public.purchase_orders;
CREATE POLICY po_select_policy ON public.purchase_orders
FOR SELECT TO authenticated
USING (
  public.current_user_role() IN ('admin', 'super_admin')
  OR (public.current_user_role() = 'user' AND created_by = auth.uid())
);

DROP POLICY IF EXISTS po_insert_policy ON public.purchase_orders;
CREATE POLICY po_insert_policy ON public.purchase_orders
FOR INSERT TO authenticated
WITH CHECK (
  (
    public.current_user_role() IN ('admin', 'super_admin')
    OR (public.current_user_role() = 'user' AND public.is_project_member(project_id))
  )
  AND created_by = auth.uid()
);

DROP POLICY IF EXISTS po_update_policy ON public.purchase_orders;
CREATE POLICY po_update_policy ON public.purchase_orders
FOR UPDATE TO authenticated
USING (
  public.current_user_role() IN ('admin', 'super_admin')
  OR (public.current_user_role() = 'user' AND created_by = auth.uid() AND status IN ('draft', 'issued'))
)
WITH CHECK (
  public.current_user_role() IN ('admin', 'super_admin')
  OR (public.current_user_role() = 'user' AND created_by = auth.uid())
);

DROP POLICY IF EXISTS po_delete_draft_policy ON public.purchase_orders;
CREATE POLICY po_delete_draft_policy ON public.purchase_orders
FOR DELETE TO authenticated
USING (
  status = 'draft'
  AND (public.current_user_role() IN ('admin', 'super_admin') OR created_by = auth.uid())
);

-- 4. Perbarui Kebijakan RLS pada tabel po_items & purchase_order_status_logs
DROP POLICY IF EXISTS po_items_policy ON public.po_items;
CREATE POLICY po_items_policy ON public.po_items
FOR ALL TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.purchase_orders po
    WHERE po.id = po_items.po_id
      AND (public.current_user_role() IN ('admin', 'super_admin') OR po.created_by = auth.uid())
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.purchase_orders po
    WHERE po.id = po_items.po_id
      AND (public.current_user_role() IN ('admin', 'super_admin') OR po.created_by = auth.uid())
  )
);

DROP POLICY IF EXISTS po_status_logs_select_policy ON public.purchase_order_status_logs;
CREATE POLICY po_status_logs_select_policy ON public.purchase_order_status_logs
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.purchase_orders po
    WHERE po.id = purchase_order_status_logs.po_id
      AND (public.current_user_role() IN ('admin', 'super_admin') OR po.created_by = auth.uid())
  )
);

-- 5. Perbarui Kebijakan RLS pada tabel payment_requests
DROP POLICY IF EXISTS payment_requests_select_policy ON public.payment_requests;
CREATE POLICY payment_requests_select_policy ON public.payment_requests
FOR SELECT TO authenticated
USING (
  public.current_user_role() IN ('admin', 'super_admin')
  OR (public.current_user_role() = 'user' AND requester_id = auth.uid())
);

DROP POLICY IF EXISTS payment_requests_insert_policy ON public.payment_requests;
CREATE POLICY payment_requests_insert_policy ON public.payment_requests
FOR INSERT TO authenticated
WITH CHECK (
  requester_id = auth.uid()
  AND status IN ('draft', 'submitted')
  AND (
    public.current_user_role() IN ('admin', 'super_admin')
    OR (public.current_user_role() = 'user' AND public.is_project_member(project_id))
  )
);

DROP POLICY IF EXISTS payment_requests_update_requester ON public.payment_requests;
CREATE POLICY payment_requests_update_requester ON public.payment_requests
FOR UPDATE TO authenticated
USING (
  (public.current_user_role() IN ('admin', 'super_admin') OR requester_id = auth.uid())
  AND status IN ('draft', 'rejected')
)
WITH CHECK (
  (public.current_user_role() IN ('admin', 'super_admin') OR requester_id = auth.uid())
  AND status IN ('draft', 'rejected')
);

DROP POLICY IF EXISTS payment_requests_delete_draft ON public.payment_requests;
CREATE POLICY payment_requests_delete_draft ON public.payment_requests
FOR DELETE TO authenticated
USING (
  (public.current_user_role() IN ('admin', 'super_admin') OR requester_id = auth.uid())
  AND status = 'draft'
);
