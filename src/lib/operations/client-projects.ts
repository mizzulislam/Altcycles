import { demoStore, getDemoActor } from "@/lib/data-service";
import { cachedQuery } from "@/lib/realtime-cache";
import { isDemoMode, supabase } from "@/lib/supabase";
import type {
  ClientPurchaseOrderRow,
  HandoverReportRow,
  MilestoneRow,
  ProgressReportRow,
  ProjectDocumentRow,
  ProjectProgressRow,
  QuotationItemRow,
  QuotationRow,
  ReceiptRow,
  SalesInvoiceRow,
  UatChecklistRow,
  UatItemRow,
} from "@/types/database.types";

// =============================================================================
// DOMAIN SUB-MODULE RE-EXPORTS (100% Backward Compatible Facade)
// =============================================================================

export * from "@/lib/operations/client-projects-po";
export * from "@/lib/operations/client-projects-docs";
export * from "@/lib/operations/client-projects-termin";

// =============================================================================
// WORKSPACE BUNDLE AGGREGATOR
// =============================================================================

export interface ProjectWorkspaceBundle {
  quotations: QuotationRow[];
  quotationItems: QuotationItemRow[];
  clientPos: ClientPurchaseOrderRow[];
  documents: ProjectDocumentRow[];
  milestones: MilestoneRow[];
  bakpList: ProgressReportRow[];
  uatList: UatChecklistRow[];
  uatItems: UatItemRow[];
  bastList: HandoverReportRow[];
  progressEntries: ProjectProgressRow[];
  invoices: SalesInvoiceRow[];
  receipts: ReceiptRow[];
}

export interface DashboardBillingSummary {
  invoices: SalesInvoiceRow[];
  pendingClientPosCount: number;
}

/**
 * Query ringan khusus Dashboard Bendahara (`/admin/dashboard`) — Item 9.
 * Hanya mengambil `sales_invoices` dan jumlah `client_purchase_orders` berstatus
 * `pending_verification` (2 tabel), menggantikan `getProjectWorkspace()` penuh (12 tabel).
 */
export async function getDashboardBillingSummary(): Promise<DashboardBillingSummary> {
  return cachedQuery("workspace:dashboard_billing_summary", async () => {
    if (isDemoMode || !supabase) {
      getDemoActor();
      return {
        invoices: structuredClone(demoStore.salesInvoices),
        pendingClientPosCount: demoStore.clientPos.filter(
          (c) => c.status === "pending_verification",
        ).length,
      };
    }

    const [invRes, cpoRes] = await Promise.all([
      supabase
        .from("sales_invoices")
        .select("*")
        .order("invoice_date", { ascending: false }),
      supabase
        .from("client_purchase_orders")
        .select("id, status")
        .eq("status", "pending_verification"),
    ]);

    return {
      invoices: (invRes.data as SalesInvoiceRow[]) ?? [],
      pendingClientPosCount: (cpoRes.data ?? []).length,
    };
  });
}

export async function getProjectWorkspace(
  projectId?: string,
): Promise<ProjectWorkspaceBundle> {
  return cachedQuery(`workspace:${projectId ?? "all"}`, async () => {
    if (isDemoMode || !supabase) {
      getDemoActor();
      const filterPrj = <T extends { project_id: string | null }>(arr: T[]) =>
        projectId ? arr.filter((x) => x.project_id === projectId) : arr;

      const quotations = structuredClone(filterPrj(demoStore.quotations));
      const qIds = new Set(quotations.map((q) => q.id));
      const uatList = structuredClone(filterPrj(demoStore.uatChecklists));
      const uIds = new Set(uatList.map((u) => u.id));
      const invoices = structuredClone(filterPrj(demoStore.salesInvoices));
      const iIds = new Set(invoices.map((i) => i.id));

      return {
        quotations,
        quotationItems: structuredClone(
          demoStore.quotationItems.filter((qi) => qIds.has(qi.quotation_id)),
        ),
        clientPos: structuredClone(
          projectId
            ? demoStore.clientPos.filter(
                (c) => c.project_id === projectId || c.project_id === null,
              )
            : demoStore.clientPos,
        ),
        documents: structuredClone(filterPrj(demoStore.projectDocuments)),
        milestones: structuredClone(filterPrj(demoStore.milestones)).sort(
          (a, b) => a.sequence_no - b.sequence_no,
        ),
        bakpList: structuredClone(filterPrj(demoStore.progressReports)),
        uatList,
        uatItems: structuredClone(
          demoStore.uatItems.filter((ui) => uIds.has(ui.uat_id)),
        ),
        bastList: structuredClone(filterPrj(demoStore.handoverReports)),
        progressEntries: structuredClone(filterPrj(demoStore.projectProgress)),
        invoices,
        receipts: structuredClone(
          demoStore.receipts.filter((r) => iIds.has(r.invoice_id)),
        ),
      };
    }

    const [
      qRes,
      cpoRes,
      docRes,
      msRes,
      bakpRes,
      uatRes,
      bastRes,
      progRes,
      invRes,
    ] = await Promise.all([
      projectId
        ? supabase.from("quotations").select("*").eq("project_id", projectId)
        : supabase.from("quotations").select("*"),
      projectId
        ? supabase
            .from("client_purchase_orders")
            .select("*")
            .or(`project_id.eq.${projectId},project_id.is.null`)
            .order("created_at", { ascending: false })
        : supabase
            .from("client_purchase_orders")
            .select("*")
            .order("created_at", { ascending: false }),
      projectId
        ? supabase.from("project_documents").select("*").eq("project_id", projectId)
        : supabase.from("project_documents").select("*"),
      projectId
        ? supabase.from("milestones").select("*").eq("project_id", projectId).order("sequence_no")
        : supabase.from("milestones").select("*").order("sequence_no"),
      projectId
        ? supabase.from("progress_reports").select("*").eq("project_id", projectId)
        : supabase.from("progress_reports").select("*"),
      projectId
        ? supabase.from("uat_checklists").select("*").eq("project_id", projectId)
        : supabase.from("uat_checklists").select("*"),
      projectId
        ? supabase.from("handover_reports").select("*").eq("project_id", projectId)
        : supabase.from("handover_reports").select("*"),
      projectId
        ? supabase.from("project_progress").select("*").eq("project_id", projectId).order("progress_date")
        : supabase.from("project_progress").select("*").order("progress_date"),
      projectId
        ? supabase.from("sales_invoices").select("*").eq("project_id", projectId).order("invoice_date", { ascending: false })
        : supabase.from("sales_invoices").select("*").order("invoice_date", { ascending: false }),
    ]);

    const quotationIds = (qRes.data ?? []).map((q) => q.id);
    const uatIds = (uatRes.data ?? []).map((u) => u.id);
    const invoiceIds = (invRes.data ?? []).map((inv) => inv.id);

    const [qiRes, uiRes, kwRes] = await Promise.all([
      projectId
        ? quotationIds.length > 0
          ? supabase.from("quotation_items").select("*").in("quotation_id", quotationIds).order("line_no")
          : Promise.resolve({ data: [] as QuotationItemRow[] })
        : supabase.from("quotation_items").select("*").order("line_no"),
      projectId
        ? uatIds.length > 0
          ? supabase.from("uat_items").select("*").in("uat_id", uatIds).order("line_no")
          : Promise.resolve({ data: [] as UatItemRow[] })
        : supabase.from("uat_items").select("*").order("line_no"),
      projectId
        ? invoiceIds.length > 0
          ? supabase.from("receipts").select("*").in("invoice_id", invoiceIds).order("receipt_date", { ascending: false })
          : Promise.resolve({ data: [] as ReceiptRow[] })
        : supabase.from("receipts").select("*").order("receipt_date", { ascending: false }),
    ]);

    return {
      quotations: qRes.data ?? [],
      quotationItems: qiRes.data ?? [],
      clientPos: cpoRes.data ?? [],
      documents: docRes.data ?? [],
      milestones: msRes.data ?? [],
      bakpList: bakpRes.data ?? [],
      uatList: uatRes.data ?? [],
      uatItems: uiRes.data ?? [],
      bastList: bastRes.data ?? [],
      progressEntries: progRes.data ?? [],
      invoices: invRes.data ?? [],
      receipts: kwRes.data ?? [],
    };
  });
}
