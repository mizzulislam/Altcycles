import * as React from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { ConfirmActionDialog } from "@/components/shared/confirm-dialog";
import {
  listAccounts,
  listProfiles,
  listProjects,
} from "@/lib/data-service";
import { useLanguage } from "@/lib/i18n";
import {
  deletePaymentRequests,
  listPaymentRequests,
  listPurchaseOrders,
} from "@/lib/operations-service";
import { useRealtimeSync } from "@/lib/realtime-cache";
import type {
  AccountRow,
  AttachmentRow,
  PaymentRequestRow,
  ProfileRow,
  ProjectRow,
  PurchaseOrderRow,
  VendorRow,
} from "@/types/database.types";
import { listVendors } from "@/lib/services/master-data-service";
import {
  handleDownloadPaPdf,
  handleDownloadPaWord,
  handleExportCsv,
  handleExportExcel,
  handleExportPdf,
} from "./user-payments/user-payments-export-handlers";
import { UserPaymentsKpiGrid } from "./user-payments/user-payments-kpi-grid";
import { UserPaymentsTable } from "./user-payments/user-payments-table";
import { UserPaymentCreateDialog } from "./user-payments/user-payment-create-dialog";
import { UserPaymentReviseDialog } from "./user-payments/user-payment-revise-dialog";

export function UserPaymentsPage() {
  const { t, language } = useLanguage();
  const [requests, setRequests] = React.useState<PaymentRequestRow[]>([]);
  const [attachments, setAttachments] = React.useState<AttachmentRow[]>([]);
  const [projects, setProjects] = React.useState<ProjectRow[]>([]);
  const [profiles, setProfiles] = React.useState<ProfileRow[]>([]);
  const [expenseAccounts, setExpenseAccounts] = React.useState<AccountRow[]>([]);
  const [myPos, setMyPos] = React.useState<PurchaseOrderRow[]>([]);
  const [vendors, setVendors] = React.useState<VendorRow[]>([]);
  const [loading, setLoading] = React.useState(true);

  const [createOpen, setCreateOpen] = React.useState(false);
  const [reviseTarget, setReviseTarget] = React.useState<PaymentRequestRow | null>(null);

  // Status edit multi-select & delete konfirmasi
  const [isEditing, setIsEditing] = React.useState(false);
  const [selectedRequestIds, setSelectedRequestIds] = React.useState<string[]>([]);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = React.useState(false);
  const [singleDeleteTarget, setSingleDeleteTarget] = React.useState<PaymentRequestRow | null>(null);

  const reload = React.useCallback(async () => {
    setLoading(true);
    try {
      const [paRes, prjRes, accs, poRes, vnds, profs] = await Promise.all([
        listPaymentRequests(),
        listProjects(),
        listAccounts(),
        listPurchaseOrders(),
        listVendors().catch(() => [] as VendorRow[]),
        listProfiles().catch(() => [] as ProfileRow[]),
      ]);
      setRequests(paRes.requests);
      setAttachments(paRes.attachments);
      setProjects(prjRes.projects);
      setVendors(vnds);
      setProfiles(profs);
      const allExpense = accs.filter(
        (a) => a.is_active && a.is_postable && a.account_type === "expense",
      );
      const claimableExpense = allExpense.filter(
        (a) => a.system_tag !== "profit_sharing_expense" && a.code !== "6-1401",
      );
      const expOnly = claimableExpense.length > 0 ? claimableExpense : allExpense;
      setExpenseAccounts(expOnly);
      setMyPos(poRes.orders.filter((o) => o.status === "issued"));
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : t("approvals:load_error", "Gagal memuat pengajuan pembayaran."),
      );
    } finally {
      setLoading(false);
    }
  }, [t]);

  React.useEffect(() => {
    void reload();
  }, [reload]);

  useRealtimeSync(reload, [
    "payment_requests",
    "attachments",
    "projects",
    "vendors",
    "purchase_orders",
  ]);

  const projectMap = React.useMemo(
    () => new Map(projects.map((p) => [p.id, `${p.code} - ${p.name}`])),
    [projects],
  );
  const accountMap = React.useMemo(
    () => new Map(expenseAccounts.map((a) => [a.id, `${a.code} - ${a.name}`])),
    [expenseAccounts],
  );

  const exportContext = {
    requests,
    attachments,
    projectMap,
    accountMap,
    t,
    language: (language ?? "id") as "id" | "en",
  };

  const pendingCount = requests.filter((r) => r.status === "submitted").length;
  const approvedCount = requests.filter((r) => r.status === "approved").length;
  const totalPaidAmount = requests
    .filter((r) => r.status === "paid")
    .reduce((s, r) => s + r.amount, 0);

  async function handleDeleteConfirmed() {
    const idsToDelete = singleDeleteTarget ? [singleDeleteTarget.id] : selectedRequestIds;
    if (idsToDelete.length === 0) return;
    try {
      await deletePaymentRequests(idsToDelete);
      toast.success(
        singleDeleteTarget
          ? `Pengajuan ${singleDeleteTarget.request_number} berhasil dihapus.`
          : `${idsToDelete.length} pengajuan berhasil dihapus.`,
      );
      setDeleteConfirmOpen(false);
      setSingleDeleteTarget(null);
      setSelectedRequestIds([]);
      setIsEditing(false);
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menghapus pengajuan.");
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("approvals:user.page_title")}
        description={t("approvals:user.page_desc")}
      />

      {/* Ringkasan KPI Pengajuan Pembayaran */}
      <UserPaymentsKpiGrid
        pendingCount={pendingCount}
        approvedCount={approvedCount}
        totalPaidAmount={totalPaidAmount}
        t={t}
      />

      {/* Tabel Pengajuan Pembayaran */}
      <UserPaymentsTable
        loading={loading}
        requests={requests}
        attachments={attachments}
        projects={projects}
        isEditing={isEditing}
        setIsEditing={setIsEditing}
        selectedRequestIds={selectedRequestIds}
        setSelectedRequestIds={setSelectedRequestIds}
        onDeleteSelected={() => setDeleteConfirmOpen(true)}
        onOpenCreate={() => setCreateOpen(true)}
        onSelectEdit={(req) => setReviseTarget(req)}
        onSelectDelete={(req) => {
          setSingleDeleteTarget(req);
          setDeleteConfirmOpen(true);
        }}
        onSelectRevise={(req) => setReviseTarget(req)}
        onDownloadPdf={(req) => void handleDownloadPaPdf(req, attachments, projectMap, accountMap, t, profiles)}
        onDownloadWord={(req) => void handleDownloadPaWord(req, attachments, projectMap, accountMap, t)}
        onExportExcel={() => void handleExportExcel(exportContext)}
        onExportPdf={() => void handleExportPdf(exportContext)}
        onExportCsv={() => void handleExportCsv(exportContext)}
        t={t}
        language={(language ?? "id") as "id" | "en"}
      />

      {/* Dialog Buat Pengajuan Pembayaran Baru */}
      <UserPaymentCreateDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        projects={projects}
        expenseAccounts={expenseAccounts}
        myPos={myPos}
        vendors={vendors}
        onSuccess={reload}
        t={t}
      />

      {/* Dialog Ajukan Ulang / Edit Pengajuan */}
      <UserPaymentReviseDialog
        target={reviseTarget}
        onClose={() => setReviseTarget(null)}
        onSuccess={reload}
        t={t}
      />

      {/* Dialog Konfirmasi Hapus Pengajuan */}
      <ConfirmActionDialog
        open={deleteConfirmOpen}
        onOpenChange={(open) => {
          setDeleteConfirmOpen(open);
          if (!open) setSingleDeleteTarget(null);
        }}
        title="Konfirmasi Hapus Pengajuan Pembayaran"
        description={
          singleDeleteTarget
            ? `Apakah Anda yakin ingin menghapus pengajuan ${singleDeleteTarget.request_number} (${singleDeleteTarget.purpose})? Tindakan ini tidak dapat dibatalkan.`
            : `Apakah Anda yakin ingin menghapus ${selectedRequestIds.length} pengajuan yang dipilih? Tindakan ini tidak dapat dibatalkan.`
        }
        confirmLabel="Hapus Pengajuan"
        cancelLabel="Batal"
        destructive
        onConfirm={handleDeleteConfirmed}
      />
    </div>
  );
}
