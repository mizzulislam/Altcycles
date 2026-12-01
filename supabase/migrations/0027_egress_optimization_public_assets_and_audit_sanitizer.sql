-- =============================================================================
-- Migration 0027: Optimasi Supabase Egress & Database Size
-- 1. Provisioning bucket publik `altcycles-public-assets` khusus aset tampilan
--    non-sensitif (banner/flyer login, logo perusahaan, logo klien, foto profil)
--    agar memanfaatkan Browser Cache & Cached Egress CDN (5 GB terpisah).
--    Catatan: TTD, paraf, bukti PKP, dan bukti tagihan tetap berada di bucket
--    privat `altcycles-files`.
-- 2. Sanitasi otomatis string Base64 raksasa pada trigger `record_audit_log()`
--    agar tabel `audit_logs` tidak membengkak oleh salinan biner gambar.
-- =============================================================================

-- 1. Provisioning Bucket Publik `altcycles-public-assets`
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'buckets') THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'altcycles-public-assets',
      'altcycles-public-assets',
      true,
      5242880,
      ARRAY[
        'image/webp',
        'image/png',
        'image/jpeg',
        'image/svg+xml'
      ]::text[]
    )
    ON CONFLICT (id) DO UPDATE SET
      public = true,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;
  END IF;
END $$;

-- 2. Kebijakan RLS Storage pada bucket `altcycles-public-assets`
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'objects') THEN
    DROP POLICY IF EXISTS altcycles_public_assets_select ON storage.objects;
    DROP POLICY IF EXISTS altcycles_public_assets_insert ON storage.objects;
    DROP POLICY IF EXISTS altcycles_public_assets_update ON storage.objects;
    DROP POLICY IF EXISTS altcycles_public_assets_delete ON storage.objects;

    -- Akses baca publik (termasuk pengunjung /login sebelum masuk) agar CDN & browser cache aktif penuh
    CREATE POLICY altcycles_public_assets_select ON storage.objects
    FOR SELECT TO public
    USING (bucket_id = 'altcycles-public-assets');

    -- Hanya pengguna internal aktif yang boleh mengunggah/memperbarui/menghapus aset publik
    CREATE POLICY altcycles_public_assets_insert ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (
      bucket_id = 'altcycles-public-assets'
      AND public.is_active_user()
    );

    CREATE POLICY altcycles_public_assets_update ON storage.objects
    FOR UPDATE TO authenticated
    USING (
      bucket_id = 'altcycles-public-assets'
      AND public.is_active_user()
    )
    WITH CHECK (
      bucket_id = 'altcycles-public-assets'
      AND public.is_active_user()
    );

    CREATE POLICY altcycles_public_assets_delete ON storage.objects
    FOR DELETE TO authenticated
    USING (
      bucket_id = 'altcycles-public-assets'
      AND public.is_active_user()
    );
  END IF;
END $$;

-- 3. Helper sanitasi Base64 Data URL pada snapshot JSONB untuk audit_logs
CREATE OR REPLACE FUNCTION public.sanitize_audit_jsonb(p_data JSONB)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_result JSONB := '{}'::jsonb;
  v_key TEXT;
  v_val JSONB;
  v_txt TEXT;
BEGIN
  IF p_data IS NULL OR jsonb_typeof(p_data) <> 'object' THEN
    RETURN p_data;
  END IF;

  FOR v_key, v_val IN SELECT * FROM jsonb_each(p_data)
  LOOP
    IF jsonb_typeof(v_val) = 'string' THEN
      v_txt := v_val #>> '{}';
      IF v_txt LIKE 'data:image/%'
         OR v_txt LIKE 'data:application/%'
         OR (length(v_txt) > 4000 AND position(';base64,' IN v_txt) > 0) THEN
        v_result := v_result || jsonb_build_object(
          v_key,
          '[BASE64_OMITTED_' || length(v_txt)::TEXT || '_CHARS]'
        );
      ELSE
        v_result := v_result || jsonb_build_object(v_key, v_val);
      END IF;
    ELSE
      v_result := v_result || jsonb_build_object(v_key, v_val);
    END IF;
  END LOOP;

  RETURN v_result;
END;
$$;

-- 4. Perbarui trigger record_audit_log agar tidak menyalin string Base64 raksasa ke audit_logs
CREATE OR REPLACE FUNCTION public.record_audit_log()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id UUID;
  v_actor_role TEXT;
  v_entity_id TEXT;
BEGIN
  v_actor_id := auth.uid();
  IF v_actor_id IS NOT NULL THEN
    SELECT role::TEXT INTO v_actor_role FROM public.profiles WHERE id = v_actor_id;
  ELSE
    v_actor_role := current_user;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_entity_id := COALESCE(to_jsonb(NEW) ->> 'id', to_jsonb(NEW) ->> 'doc_type', 'unknown');
    INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_name, entity_id, old_data, new_data)
    VALUES (
      v_actor_id,
      v_actor_role,
      'INSERT',
      TG_TABLE_NAME,
      v_entity_id,
      NULL,
      public.sanitize_audit_jsonb(to_jsonb(NEW))
    );
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF to_jsonb(OLD) IS DISTINCT FROM to_jsonb(NEW) THEN
      v_entity_id := COALESCE(to_jsonb(NEW) ->> 'id', to_jsonb(NEW) ->> 'doc_type', 'unknown');
      INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_name, entity_id, old_data, new_data)
      VALUES (
        v_actor_id,
        v_actor_role,
        'UPDATE',
        TG_TABLE_NAME,
        v_entity_id,
        public.sanitize_audit_jsonb(to_jsonb(OLD)),
        public.sanitize_audit_jsonb(to_jsonb(NEW))
      );
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    v_entity_id := COALESCE(to_jsonb(OLD) ->> 'id', to_jsonb(OLD) ->> 'doc_type', 'unknown');
    INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_name, entity_id, old_data, new_data)
    VALUES (
      v_actor_id,
      v_actor_role,
      'DELETE',
      TG_TABLE_NAME,
      v_entity_id,
      public.sanitize_audit_jsonb(to_jsonb(OLD)),
      NULL
    );
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;
