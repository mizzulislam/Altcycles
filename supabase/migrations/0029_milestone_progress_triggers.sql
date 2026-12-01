-- =============================================================================
-- Migration 0029: Dukungan Jenis Pemicu Termin (DP, Progres Proyek, Pelunasan)
-- & Target Progres Proyek (%) pada tabel `milestones` + RPC `save_project_milestones`
-- =============================================================================

-- 1. Tambah kolom trigger_type & target_progress_pct pada public.milestones
ALTER TABLE public.milestones
  ADD COLUMN IF NOT EXISTS trigger_type TEXT NOT NULL DEFAULT 'milestone'
    CHECK (trigger_type IN ('dp', 'progress', 'milestone', 'final_settlement')),
  ADD COLUMN IF NOT EXISTS target_progress_pct NUMERIC(5,2)
    CHECK (target_progress_pct IS NULL OR (target_progress_pct >= 0 AND target_progress_pct <= 100));

-- 2. Backfill data termin eksisting agar konsisten dengan flag DP / Pelunasan
UPDATE public.milestones
SET trigger_type = CASE
  WHEN is_down_payment THEN 'dp'
  WHEN is_final_settlement THEN 'final_settlement'
  ELSE 'progress'
END
WHERE trigger_type = 'milestone';

-- 3. Perbarui RPC save_project_milestones agar menerima & menyimpan trigger_type & target_progress_pct
CREATE OR REPLACE FUNCTION public.save_project_milestones(p_project_id uuid, p_milestones jsonb)
RETURNS SETOF public.milestones
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_project public.projects%ROWTYPE;
  v_total_pct NUMERIC(7,2) := 0;
  v_total_amt BIGINT := 0;
  v_count INT := 0;
  v_item JSONB;
  v_has_posted BOOLEAN := false;
  v_has_locked_milestone BOOLEAN := false;
  v_trigger TEXT;
  v_is_dp BOOLEAN;
  v_is_final BOOLEAN;
  v_target_prog NUMERIC(5,2);
BEGIN
  IF public.current_user_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Hanya Admin yang berwenang mengatur termin proyek.';
  END IF;

  SELECT * INTO v_project FROM public.projects WHERE id = p_project_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Proyek tidak ditemukan.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.journals j
    WHERE j.project_id = p_project_id AND j.status = 'posted'
  ) INTO v_has_posted;

  SELECT EXISTS (
    SELECT 1
    FROM public.milestones m
    WHERE m.project_id = p_project_id
      AND (
        EXISTS (SELECT 1 FROM public.progress_reports pr WHERE pr.milestone_id = m.id)
        OR EXISTS (SELECT 1 FROM public.sales_invoices si WHERE si.milestone_id = m.id)
      )
  ) INTO v_has_locked_milestone;

  IF v_has_locked_milestone THEN
    RAISE EXCEPTION 'Jadwal termin tidak dapat disusun ulang karena sebagian termin sudah memiliki BAKP atau Invoice terkait.';
  END IF;

  SELECT
    COUNT(*),
    COALESCE(SUM((elem ->> 'percentage')::NUMERIC(5,2)), 0),
    COALESCE(SUM((elem ->> 'amount')::BIGINT), 0)
  INTO v_count, v_total_pct, v_total_amt
  FROM jsonb_array_elements(p_milestones) AS elem;

  IF v_count < 1 THEN
    RAISE EXCEPTION 'Minimal harus ada 1 termin pembayaran.';
  END IF;

  IF v_total_pct <> 100.00 THEN
    RAISE EXCEPTION 'Total persentase termin per proyek harus tepat 100%% (saat ini: %%%) (BR-17).', v_total_pct;
  END IF;

  IF v_project.contract_value > 0 AND v_total_amt <> v_project.contract_value THEN
    RAISE EXCEPTION 'Total nilai termin (Rp%) harus sama dengan nilai kontrak proyek (Rp%).',
      v_total_amt, v_project.contract_value;
  END IF;

  DELETE FROM public.milestones WHERE project_id = p_project_id;

  v_count := 0;
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_milestones)
  LOOP
    v_count := v_count + 1;
    v_is_dp := COALESCE((v_item ->> 'is_down_payment')::BOOLEAN, false);
    v_is_final := COALESCE((v_item ->> 'is_final_settlement')::BOOLEAN, false);
    v_trigger := COALESCE(
      NULLIF(v_item ->> 'trigger_type', ''),
      CASE
        WHEN v_is_dp THEN 'dp'
        WHEN v_is_final THEN 'final_settlement'
        ELSE 'progress'
      END
    );
    IF v_trigger NOT IN ('dp', 'progress', 'milestone', 'final_settlement') THEN
      v_trigger := 'progress';
    END IF;
    v_is_dp := (v_trigger = 'dp') OR v_is_dp;
    v_is_final := (v_trigger = 'final_settlement') OR v_is_final;

    v_target_prog := CASE
      WHEN v_trigger = 'progress' AND NULLIF(v_item ->> 'target_progress_pct', '') IS NOT NULL
        THEN (v_item ->> 'target_progress_pct')::NUMERIC(5,2)
      WHEN v_trigger = 'final_settlement'
        THEN 100.00
      ELSE NULL
    END;

    INSERT INTO public.milestones (
      project_id,
      sequence_no,
      name,
      is_down_payment,
      is_final_settlement,
      trigger_type,
      target_progress_pct,
      percentage,
      amount,
      achievement_criteria,
      status
    )
    VALUES (
      p_project_id,
      v_count,
      v_item ->> 'name',
      v_is_dp,
      v_is_final,
      v_trigger,
      v_target_prog,
      (v_item ->> 'percentage')::NUMERIC(5,2),
      (v_item ->> 'amount')::BIGINT,
      v_item ->> 'achievement_criteria',
      'planned'
    );
  END LOOP;

  UPDATE public.projects
  SET term_count = v_count,
      has_posted_journal = v_has_posted
  WHERE id = p_project_id;

  RETURN QUERY
  SELECT * FROM public.milestones WHERE project_id = p_project_id ORDER BY sequence_no;
END;
$$;
