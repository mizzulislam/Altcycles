// Supabase Edge Function: buyer-submit-po
// Publik tanpa login untuk Portal Pembeli (UC-34, FR-PB1..3, FR-PB7, BR-18):
// 1. Memverifikasi token anti-bot Cloudflare Turnstile di sisi server
// 2. Melakukan hash SHA-256 pada IP pengakses untuk pembatasan laju (rate limit) tanpa menyimpan IP mentah
// 3. Memanggil RPC rpc_buyer_submit_po melalui service_role (kunci tabel tetap tertutup dari anon)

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

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface SubmitPoRequest {
  clientName: string;
  clientCompany?: string;
  clientEmail: string;
  clientPhone?: string;
  quotationReference?: string;
  poValue: number;
  items: Array<{ item: string; qty: number; price: number }>;
  turnstileToken?: string;
}

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

Deno.serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const turnstileSecret = Deno.env.get("TURNSTILE_SECRET_KEY") ?? "";
    const ipHashSalt = Deno.env.get("IP_HASH_SALT") ?? "altcycles-po-salt";

    const body = (await req.json()) as SubmitPoRequest;

    const clientName = body.clientName?.trim() ?? "";
    const clientEmail = body.clientEmail?.trim() ?? "";
    const clientCompany = body.clientCompany?.trim() ?? "";
    const clientPhone = body.clientPhone?.trim() ?? "";
    const quotationReference = body.quotationReference?.trim() ?? "";
    const rawItems = Array.isArray(body.items) ? body.items : [];

    if (
      clientName.length < 2 ||
      clientName.length > 150 ||
      !EMAIL_REGEX.test(clientEmail) ||
      clientEmail.length > 160 ||
      clientCompany.length > 180 ||
      clientPhone.length > 40 ||
      quotationReference.length > 100 ||
      !Number.isFinite(body.poValue) ||
      body.poValue <= 0 ||
      rawItems.length === 0 ||
      rawItems.length > 100
    ) {
      return new Response(
        JSON.stringify({ error: "Data identitas klien, rincian item, atau nilai PO tidak valid." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const sanitizedItems = rawItems.map((it) => ({
      item: typeof it?.item === "string" ? it.item.trim().slice(0, 200) : "",
      qty: Number(it?.qty),
      price: Number(it?.price),
    }));
    if (
      sanitizedItems.some(
        (it) =>
          it.item.length === 0 ||
          !Number.isFinite(it.qty) ||
          it.qty <= 0 ||
          !Number.isFinite(it.price) ||
          it.price < 0,
      )
    ) {
      return new Response(
        JSON.stringify({ error: "Setiap item PO wajib memiliki nama, kuantitas > 0, dan harga valid." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const clientIp =
      req.headers.get("cf-connecting-ip") ??
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      "unknown";

    const allowUnverified = Deno.env.get("ALLOW_UNVERIFIED_BUYER_PO") === "true";

    // Wajibkan verifikasi Cloudflare Turnstile di produksi kecuali secara eksplisit diizinkan untuk dev
    if (!turnstileSecret && !allowUnverified) {
      return new Response(
        JSON.stringify({
          error: "Verifikasi keamanan Turnstile belum dikonfigurasi di server.",
        }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (turnstileSecret) {
      if (!body.turnstileToken) {
        return new Response(
          JSON.stringify({ error: "Verifikasi keamanan Turnstile wajib dilengkapi." }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }

      const formData = new FormData();
      formData.append("secret", turnstileSecret);
      formData.append("response", body.turnstileToken);
      formData.append("remoteip", clientIp);

      const verifyRes = await fetch(
        "https://challenges.cloudflare.com/turnstile/v0/siteverify",
        { method: "POST", body: formData },
      );
      const verifyJson = (await verifyRes.json()) as { success?: boolean };
      if (!verifyJson.success) {
        return new Response(
          JSON.stringify({ error: "Verifikasi anti-bot gagal. Silakan muat ulang halaman." }),
          { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }
    }

    const ipHash = await sha256Hex(`${ipHashSalt}:${clientIp}`);
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const { data, error } = await adminClient.rpc("rpc_buyer_submit_po", {
      p_client_name: clientName,
      p_client_company: clientCompany,
      p_client_email: clientEmail,
      p_client_phone: clientPhone,
      p_quotation_reference: quotationReference,
      p_po_value: Math.round(body.poValue),
      p_items: sanitizedItems,
      p_ip_hash: ipHash,
    });

    if (error) {
      console.error("rpc_buyer_submit_po error:", error.message);
      const isRateLimit = error.message.includes("Batas laju");
      return new Response(
        JSON.stringify({
          error: isRateLimit
            ? "Terlalu banyak pengajuan dalam waktu singkat. Silakan coba lagi nanti."
            : "Gagal mengirim Purchase Order. Periksa kembali data Anda.",
        }),
        {
          status: isRateLimit ? 429 : 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    return new Response(JSON.stringify(data), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("buyer-submit-po exception:", err);
    return new Response(JSON.stringify({ error: "Terjadi kesalahan internal pada server." }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});

