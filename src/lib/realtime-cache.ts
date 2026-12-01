import * as React from "react";
import { isDemoMode, supabase } from "@/lib/supabase";

interface CacheEntry<T = unknown> {
  data: T;
  timestamp: number;
}

const memoryCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<unknown>>();

const DATA_UPDATED_EVENT = "altcycles:data-updated";
const BROADCAST_CHANNEL_NAME = "altcycles_realtime_sync_v1";

/**
 * Tabel log/counter internal yang tidak perlu memicu invalidasi cache & refetch massal via Realtime.
 */
const REALTIME_IGNORED_TABLES = new Set([
  "audit_logs",
  "export_logs",
  "doc_sequence_counters",
  "purchase_order_status_logs",
]);

/**
 * Peta dependensi invalidasi cache per topik agar mutasi 1 modul hanya menyegarkan
 * cache yang relevan tanpa menghapus cache aset berat (seperti company_profile & login_media).
 */
const TOPIC_CACHE_PREFIXES: Record<string, string[]> = {
  company_profile: ["company:", "doc_sequences:"],
  login_media: ["login_media:"],
  login_media_items: ["login_media:"],
  doc_sequences: ["doc_sequences:"],
  doc_sequence_counters: ["doc_sequences:"],
  doc_templates: ["doc_templates:"],
  accounts: ["accounts:", "fixed_assets:", "journals:"],
  fixed_assets: ["fixed_assets:", "accounts:", "journals:"],
  periods: ["periods:", "journals:"],
  profiles: ["profiles:"],
  vendors: ["vendors:"],
  customers: ["customers:"],
  projects: ["projects:", "workspace:", "profit_sharing:"],
  project_members: ["projects:", "workspace:", "profit_sharing:"],
  purchase_orders: ["purchase_orders:", "doc_sequences:"],
  po_items: ["purchase_orders:"],
  payment_requests: ["payment_requests:", "purchase_orders:", "journals:", "notifications:", "doc_sequences:"],
  attachments: ["payment_requests:"],
  budgets: ["budgets:", "projects:", "workspace:"],
  products_services: ["products_services:"],
  notifications: ["notifications:"],
  journals: ["journals:", "profit_sharing:", "workspace:"],
  journal_lines: ["journals:", "profit_sharing:", "workspace:"],
  sales_invoices: ["workspace:", "journals:", "projects:", "doc_sequences:"],
  receipts: ["workspace:", "journals:", "doc_sequences:"],
  invoice_payments: ["workspace:", "journals:"],
  quotations: ["workspace:", "doc_sequences:"],
  quotation_items: ["workspace:"],
  client_purchase_orders: ["workspace:"],
  project_documents: ["workspace:"],
  milestones: ["workspace:"],
  progress_reports: ["workspace:"],
  uat_checklists: ["workspace:"],
  uat_items: ["workspace:"],
  handover_reports: ["workspace:"],
  project_progress: ["workspace:"],
  profit_sharing_schemes: ["profit_sharing:"],
  profit_sharing_results: ["profit_sharing:", "journals:"],
  profit_sharing_lines: ["profit_sharing:"],
};

function clearCacheByTopic(topic: string): void {
  if (!topic || topic === "all" || topic === "auth:role_switch") {
    memoryCache.clear();
    return;
  }

  const prefixes = TOPIC_CACHE_PREFIXES[topic] ?? [`${topic}:`];
  for (const key of memoryCache.keys()) {
    if (
      prefixes.some((p) => key.startsWith(p)) ||
      key.startsWith("audit_logs:list:")
    ) {
      memoryCache.delete(key);
    }
  }
}

let broadcastChannel: BroadcastChannel | null = null;
try {
  if (typeof window !== "undefined" && "BroadcastChannel" in window) {
    broadcastChannel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    broadcastChannel.onmessage = (event) => {
      if (event.data?.type === DATA_UPDATED_EVENT) {
        const topic = typeof event.data.topic === "string" ? event.data.topic : "all";
        clearCacheByTopic(topic);
        window.dispatchEvent(
          new CustomEvent(DATA_UPDATED_EVENT, {
            detail: { source: "broadcast", topic, ts: Date.now() },
          }),
        );
      }
    };
  }
} catch {
  // Ignore if BroadcastChannel is not supported
}

/**
 * Mengambil nilai terakhir dari cache memori secara sinkron (jika tersedia).
 */
export function peekCache<T>(key: string): T | undefined {
  const entry = memoryCache.get(key);
  return entry ? (entry.data as T) : undefined;
}

/**
 * Menjalankan query dengan fitur:
 * 1. Request Deduplication (mencegah query identik dieksekusi ganda secara paralel)
 * 2. In-Memory SWR Cache (mengembalikan hasil instan saat berpindah tab/halaman,
 *    sembari menyegarkan data secara senyap di latar belakang jika melewati staleMs).
 */
export async function cachedQuery<T>(
  key: string,
  fetcher: () => Promise<T>,
  options?: { staleMs?: number; forceRefresh?: boolean },
): Promise<T> {
  const staleMs = options?.staleMs ?? 60_000;
  const now = Date.now();
  const existing = memoryCache.get(key) as CacheEntry<T> | undefined;

  if (!options?.forceRefresh && existing) {
    const age = now - existing.timestamp;
    if (age < staleMs) {
      return existing.data;
    }
    // Stale-while-revalidate senyap: perbarui cache memori tanpa memicu badai refetch ke modul lain
    if (!inFlightRequests.has(key)) {
      const bgPromise = fetcher()
        .then((fresh) => {
          memoryCache.set(key, { data: fresh, timestamp: Date.now() });
          return fresh;
        })
        .catch(() => existing.data)
        .finally(() => {
          inFlightRequests.delete(key);
        });
      inFlightRequests.set(key, bgPromise);
    }
    return existing.data;
  }

  const inFlight = inFlightRequests.get(key) as Promise<T> | undefined;
  if (inFlight) {
    return inFlight;
  }

  const promise = fetcher()
    .then((result) => {
      memoryCache.set(key, { data: result, timestamp: Date.now() });
      return result;
    })
    .finally(() => {
      inFlightRequests.delete(key);
    });

  inFlightRequests.set(key, promise);
  return promise;
}

/**
 * Mengosongkan cache terkait topik tertentu dan memberi tahu komponen/tab aktif agar memperbarui tampilan.
 */
export function invalidateAndNotifyDataChange(topic = "all"): void {
  clearCacheByTopic(topic);
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(DATA_UPDATED_EVENT, {
        detail: { topic, ts: Date.now() },
      }),
    );
  }
  try {
    broadcastChannel?.postMessage({
      type: DATA_UPDATED_EVENT,
      topic,
      ts: Date.now(),
    });
  } catch {
    // Ignore broadcast errors
  }
}

let realtimeInitialized = false;
let realtimeDebounceTimer: ReturnType<typeof setTimeout> | null = null;
const pendingRealtimeTables = new Set<string>();

/**
 * Mengaktifkan langganan Supabase Realtime (postgres_changes) yang selektif agar perubahan
 * tabel transaksi langsung memperbarui UI tanpa memicu pembersihan cache total yang boros Egress.
 */
export function initSupabaseRealtimeSync(): () => void {
  if (realtimeInitialized || isDemoMode || !supabase) return () => {};
  realtimeInitialized = true;

  try {
    const channel = supabase
      .channel("altcycles-global-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public" },
        (payload) => {
          const tableName = payload.table ?? "";
          if (!tableName || REALTIME_IGNORED_TABLES.has(tableName)) {
            return;
          }
          pendingRealtimeTables.add(tableName);
          if (realtimeDebounceTimer) {
            clearTimeout(realtimeDebounceTimer);
          }
          realtimeDebounceTimer = setTimeout(() => {
            const tables = Array.from(pendingRealtimeTables);
            pendingRealtimeTables.clear();
            for (const tbl of tables) {
              clearCacheByTopic(tbl);
            }
            if (typeof window !== "undefined") {
              window.dispatchEvent(
                new CustomEvent(DATA_UPDATED_EVENT, {
                  detail: {
                    topic: tables.length === 1 ? tables[0] : "all",
                    tables,
                    ts: Date.now(),
                  },
                }),
              );
            }
          }, 600);
        },
      )
      .subscribe();

    return () => {
      try {
        if (supabase) void supabase.removeChannel(channel);
      } catch {
        // ignore
      }
      realtimeInitialized = false;
    };
  } catch {
    // Ignore if realtime is not enabled on the Supabase project
    return () => {};
  }
}

/**
 * Hook untuk menyegarkan data halaman secara otomatis ketika ada perubahan data lokal maupun real-time.
 */
export function useRealtimeSync(
  onRefresh: () => void | Promise<void>,
  topics?: string[],
): void {
  const callbackRef = React.useRef(onRefresh);
  const topicsRef = React.useRef(topics);
  React.useEffect(() => {
    callbackRef.current = onRefresh;
  }, [onRefresh]);
  React.useEffect(() => {
    topicsRef.current = topics;
  }, [topics]);

  React.useEffect(() => {
    initSupabaseRealtimeSync();
    let debounceId: ReturnType<typeof setTimeout> | null = null;

    const handleDataUpdated = (event: Event) => {
      const watchTopics = topicsRef.current;
      if (watchTopics && watchTopics.length > 0) {
        const detail = (event as CustomEvent<{ topic?: string; tables?: string[] }>).detail;
        const evTopic = detail?.topic;
        const evTables = detail?.tables ?? [];
        const matches =
          !evTopic ||
          evTopic === "all" ||
          evTopic === "auth:role_switch" ||
          watchTopics.includes(evTopic) ||
          evTables.some((t) => watchTopics.includes(t));
        if (!matches) return;
      }
      if (debounceId) clearTimeout(debounceId);
      debounceId = setTimeout(() => {
        void callbackRef.current();
      }, 250);
    };

    window.addEventListener(DATA_UPDATED_EVENT, handleDataUpdated);
    return () => {
      if (debounceId) clearTimeout(debounceId);
      window.removeEventListener(DATA_UPDATED_EVENT, handleDataUpdated);
    };
  }, []);
}
