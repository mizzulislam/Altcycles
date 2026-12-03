// Supabase Edge Function: admin-manage-users
// Khusus Super Admin (UC-30, FR-A3): membuat akun internal baru & mengatur status aktif/peran
// Berjalan di runtime Deno Supabase Edge Functions (Tier Gratis: 500.000 panggilan/bulan)

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const DEFAULT_ALLOWED_ORIGINS = [
  "https://altcycles.vercel.app",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
];

function buildCorsHeaders(req: Request): Record<string, string> {
  const configured = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const allowed = configured.length > 0 ? configured : DEFAULT_ALLOWED_ORIGINS;
  const reqOrigin = req.headers.get("Origin")?.trim() ?? "";
  const headers: Record<string, string> = {
    "Vary": "Origin",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  };
  if (reqOrigin && allowed.includes(reqOrigin)) {
    headers["Access-Control-Allow-Origin"] = reqOrigin;
  }
  return headers;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_ROLES = new Set(["user", "admin", "super_admin"]);

interface CreateUserPayload {
  action: "create_user" | "toggle_active" | "change_role";
  email?: string;
  password?: string;
  fullName?: string;
  role?: "user" | "admin" | "super_admin";
  targetUserId?: string;
  isActive?: boolean;
}

Deno.serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Token autentikasi tidak ditemukan." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Verifikasi pemanggil menggunakan JWT pengguna
    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userRes, error: authErr } = await callerClient.auth.getUser();
    if (authErr || !userRes.user) {
      return new Response(JSON.stringify({ error: "Sesi tidak sah." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const { data: callerProfile } = await adminClient
      .from("profiles")
      .select("id, role, roles, is_active")
      .eq("id", userRes.user.id)
      .single();

    const isSuperAdmin =
      Boolean(callerProfile?.is_active) &&
      (callerProfile?.role === "super_admin" ||
        (Array.isArray(callerProfile?.roles) && callerProfile.roles.includes("super_admin")));

    if (!isSuperAdmin || !callerProfile) {
      return new Response(
        JSON.stringify({ error: "Akses ditolak: hanya Super Admin aktif yang dapat mengelola akun." }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const body = (await req.json()) as CreateUserPayload;

    if (body.action === "create_user") {
      const email = body.email?.trim() ?? "";
      const password = body.password ?? "";
      const fullName = body.fullName?.trim() ?? "";
      if (!email || !EMAIL_REGEX.test(email) || email.length > 160) {
        return new Response(JSON.stringify({ error: "Format email tidak valid." }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (password.length < 8 || password.length > 128) {
        return new Response(JSON.stringify({ error: "Kata sandi minimal 8 karakter." }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (fullName.length < 2 || fullName.length > 120 || !body.role || !VALID_ROLES.has(body.role)) {
        return new Response(JSON.stringify({ error: "Nama lengkap atau peran pengguna tidak valid." }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
        },
      });

      if (createErr || !created.user) {
        console.error("createUser error:", createErr?.message);
        return new Response(JSON.stringify({ error: "Gagal membuat pengguna baru. Periksa apakah email sudah terdaftar." }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { error: profErr } = await adminClient
        .from("profiles")
        .update({
          created_by: callerProfile.id,
          role: body.role,
          roles: [body.role],
          full_name: fullName,
        })
        .eq("id", created.user.id);

      if (profErr) {
        console.error("profile update after createUser error:", profErr.message);
        return new Response(JSON.stringify({ error: "Akun auth dibuat tetapi gagal menyinkronkan profil." }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ userId: created.user.id }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (body.action === "toggle_active" && body.targetUserId && typeof body.isActive === "boolean") {
      if (!UUID_REGEX.test(body.targetUserId)) {
        return new Response(JSON.stringify({ error: "ID pengguna tidak valid." }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (body.targetUserId === callerProfile.id && !body.isActive) {
        return new Response(
          JSON.stringify({ error: "Super Admin tidak dapat menonaktifkan akunnya sendiri." }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }

      const { error: updErr } = await adminClient
        .from("profiles")
        .update({ is_active: body.isActive })
        .eq("id", body.targetUserId);

      if (updErr) {
        console.error("toggle_active error:", updErr.message);
        return new Response(JSON.stringify({ error: "Gagal memperbarui status aktif pengguna." }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (body.action === "change_role" && body.targetUserId && body.role) {
      if (!UUID_REGEX.test(body.targetUserId) || !VALID_ROLES.has(body.role)) {
        return new Response(JSON.stringify({ error: "Parameter perubahan peran tidak valid." }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (body.targetUserId === callerProfile.id && body.role !== "super_admin") {
        return new Response(
          JSON.stringify({ error: "Super Admin tidak dapat menurunkan perannya sendiri." }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }

      const { error: roleErr } = await adminClient
        .from("profiles")
        .update({ role: body.role, roles: [body.role] })
        .eq("id", body.targetUserId);

      if (roleErr) {
        console.error("change_role error:", roleErr.message);
        return new Response(JSON.stringify({ error: "Gagal memperbarui peran pengguna." }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ error: "Aksi tidak dikenali." }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("admin-manage-users exception:", err);
    return new Response(JSON.stringify({ error: "Terjadi kesalahan internal pada server." }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});

