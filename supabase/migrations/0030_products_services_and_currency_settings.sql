-- =============================================================================
-- Altcycles — Migrasi 0030: Sinkronisasi Katalog Produk/Layanan & Pengaturan Kurs
-- Tujuan:
--   1. Menyediakan tabel `public.services_products` beserta RLS dan 5 item awal
--      agar katalog Produk & Layanan tersinkronisasi lintas perangkat/pengguna.
--   2. Menambahkan kolom `functional_currency` dan `exchange_rates_to_idr` pada
--      `public.company_profile` agar mata uang fungsional dan kurs valas tersimpan
--      di database, bukan hanya di localStorage browser.
-- =============================================================================

-- 1. Tabel Katalog Produk & Layanan Perusahaan
CREATE TABLE IF NOT EXISTS public.services_products (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Software Development',
  description TEXT,
  unit TEXT NOT NULL DEFAULT 'Paket',
  price NUMERIC(18, 2) NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Trigger updated_at otomatis
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc WHERE proname = 'set_updated_at'
  ) THEN
    DROP TRIGGER IF EXISTS trg_services_products_updated_at ON public.services_products;
    CREATE TRIGGER trg_services_products_updated_at
    BEFORE UPDATE ON public.services_products
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
END $$;

-- Aktifkan RLS & Policies
ALTER TABLE public.services_products ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS services_products_select_policy ON public.services_products;
CREATE POLICY services_products_select_policy ON public.services_products
FOR SELECT TO authenticated, anon
USING (
  is_active = true
  OR public.current_user_role() IN ('admin', 'super_admin')
);

DROP POLICY IF EXISTS services_products_manage_admin ON public.services_products;
CREATE POLICY services_products_manage_admin ON public.services_products
FOR ALL TO authenticated
USING (public.current_user_role() IN ('admin', 'super_admin'))
WITH CHECK (public.current_user_role() IN ('admin', 'super_admin'));

-- Seed 5 layanan awal jika tabel masih kosong / belum ada itemnya
INSERT INTO public.services_products (id, code, name, category, description, unit, price, is_active, created_at, updated_at)
VALUES
  ('srv-001', 'SRV-001', 'Pengembangan Web App & Portal Perusahaan', 'Software Development', 'Arsitektur frontend modern (React/Next.js), API backend scalable, dan integrasi database performa tinggi.', 'Proyek', 35000000, true, '2026-01-10T00:00:00Z', '2026-01-10T00:00:00Z'),
  ('srv-002', 'SRV-002', 'Implementasi ERP Keuangan & Akuntansi', 'Enterprise System', 'Solusi otomatisasi jurnal umum, buku besar, penagihan termin (progress billing), dan pelaporan keuangan komprehensif.', 'Paket / Modul', 75000000, true, '2026-01-15T00:00:00Z', '2026-01-15T00:00:00Z'),
  ('srv-003', 'SRV-003', 'Desain UI/UX & Design System', 'Product Design', 'Riset pengguna, wireframing, interactive prototyping Figma, dan penyeragaman token desain sistem komponen terpadu.', 'Paket', 20000000, true, '2026-02-01T00:00:00Z', '2026-02-01T00:00:00Z'),
  ('srv-004', 'SRV-004', 'Dukungan Pemeliharaan & SLA Cloud (DevOps)', 'Cloud & DevOps', 'Pemantauan server 24/7, manajemen patch keamanan, cadangan data otomatis berkala, dan optimasi performa infrastruktur cloud.', 'Bulan', 8500000, true, '2026-02-15T00:00:00Z', '2026-02-15T00:00:00Z'),
  ('srv-005', 'SRV-005', 'Pengembangan Aplikasi Mobile (iOS & Android)', 'Mobile Development', 'Aplikasi cross-platform responsif dan native-like dengan integrasi push notification, payment gateway, dan analitik.', 'Proyek', 50000000, true, '2026-03-01T00:00:00Z', '2026-03-01T00:00:00Z')
ON CONFLICT (code) DO NOTHING;

-- 2. Kolom Mata Uang Fungsional & Kurs Valas pada company_profile
ALTER TABLE public.company_profile
  ADD COLUMN IF NOT EXISTS functional_currency TEXT NOT NULL DEFAULT 'IDR',
  ADD COLUMN IF NOT EXISTS exchange_rates_to_idr JSONB NOT NULL DEFAULT '{}'::jsonb;
