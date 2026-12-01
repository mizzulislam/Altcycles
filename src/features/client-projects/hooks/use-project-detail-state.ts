import * as React from "react";
import { useParams } from "react-router-dom";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useRealtimeSync } from "@/lib/realtime-cache";
import { roundRupiah } from "@/lib/formatters";
import {
  getCompanyProfile,
  listCustomers,
  listProjects,
} from "@/lib/data-service";
import {
  approveBakpByClient,
  createBakpReport,
  createBastHandover,
  createProjectDocument,
  createQuotation,
  createUatChecklist,
  deleteBakpReports,
  deleteBastHandovers,
  deleteClientPurchaseOrders,
  deleteProjectDocuments,
  deleteProjectMilestones,
  deleteProjectProgressEntries,
  deleteQuotations,
  deleteUatChecklists,
  getProjectWorkspace,
  recordPeriodProjectCompletion,
  saveProjectMilestonesSchedule,
  updateBakpReport,
  updateBastHandover,
  updateClientPurchaseOrder,
  updateProjectDocument,
  updateProjectMilestone,
  updateProjectProgressEntry,
  updateQuotation,
  updateUatChecklist,
  verifyClientPurchaseOrder,
  type ProjectWorkspaceBundle,
} from "@/lib/operations/client-projects";
import type {
  ClientPurchaseOrderRow,
  CompanyProfileRow,
  CustomerRow,
  HandoverReportRow,
  ProgressReportRow,
  ProjectDocumentRow,
  ProjectRow,
  QuotationRow,
  SpkCharterContent,
  UatChecklistRow,
  UatConclusion,
} from "@/types/database.types";
import {
  type DraftMilestone,
  type EditableRecord,
  type SectionKey,
  type ViewDetailState,
} from "@/features/client-projects/components/project-detail-shared";
import { type ProjectDetailTabId } from "@/features/client-projects/components/project-detail-header";
import {
  downloadBakpPdf as downloadBakpPdfHelper,
  downloadBakpWord as downloadBakpWordHelper,
  downloadBastPdf as downloadBastPdfHelper,
  downloadBastWord as downloadBastWordHelper,
  downloadProjectDocPdf as downloadProjectDocPdfHelper,
  downloadProjectDocWord as downloadProjectDocWordHelper,
  downloadQuotationPdf as downloadQuotationPdfHelper,
  downloadQuotationWord as downloadQuotationWordHelper,
  downloadUatPdf as downloadUatPdfHelper,
  downloadUatWord as downloadUatWordHelper,
  type ProjectDocContext,
} from "../project-specs-builder";
import {
  exportMilestonesToCsv,
  exportMilestonesToExcel,
  exportMilestonesToPdf,
  type ProjectMilestonesExportData,
} from "../components/project-milestones-export";
import type { QuotationDraftItem } from "../dialogs/create-quotation-dialog";
import type { UatScenarioItem } from "../dialogs/create-uat-dialog";

export function useProjectDetailState() {
  const { t } = useLanguage();
  const { projectId } = useParams<{ projectId: string }>();
  const [project, setProject] = React.useState<ProjectRow | null>(null);
  const [allProjects, setAllProjects] = React.useState<ProjectRow[]>([]);
  const [customer, setCustomer] = React.useState<CustomerRow | null>(null);
  const [company, setCompany] = React.useState<CompanyProfileRow | null>(null);
  const [bundle, setBundle] = React.useState<ProjectWorkspaceBundle | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [activeTab, setActiveTab] = React.useState<ProjectDetailTabId>("termin");
  const [editModes, setEditModes] = React.useState<Partial<Record<SectionKey, boolean>>>({});
  const [selectedIdsBySection, setSelectedIdsBySection] = React.useState<
    Partial<Record<SectionKey, string[]>>
  >({});
  const [viewModal, setViewModal] = React.useState<ViewDetailState | null>(null);
  const [editRecord, setEditRecord] = React.useState<EditableRecord | null>(null);
  const [savingEditRecord, setSavingEditRecord] = React.useState(false);
  const [deleteConfirm, setDeleteConfirm] = React.useState<{
    section: SectionKey;
    ids: string[];
    label: string;
  } | null>(null);

  // 1. Dialog Jadwal Termin (BR-17 = 100%)
  const [msDialogOpen, setMsDialogOpen] = React.useState(false);
  const [draftMilestones, setDraftMilestones] = React.useState<DraftMilestone[]>([]);
  const [savingMs, setSavingMs] = React.useState(false);

  // 2. Dialog Progres Penyelesaian Periode (Progress Billing / Deferral / Akrual)
  const [progDialogOpen, setProgDialogOpen] = React.useState(false);
  const [progressDate, setProgressDate] = React.useState("2026-12-31");
  const [cumulativePct, setCumulativePct] = React.useState(66.67);
  const [useExactRevenueOverride, setUseExactRevenueOverride] = React.useState(false);
  const [exactRevenueOverride, setExactRevenueOverride] = React.useState(80_000_000);
  const [enableAutoReverse, setEnableAutoReverse] = React.useState(false);
  const [savingProg, setSavingProg] = React.useState(false);

  // 3. Dialog Quotation (Lampiran A.1)
  const [qtDialogOpen, setQtDialogOpen] = React.useState(false);
  const [qtDate, setQtDate] = React.useState("2026-11-01");
  const [qtValidUntil, setQtValidUntil] = React.useState("2026-11-15");
  const [qtNeedSummary, setQtNeedSummary] = React.useState("");
  const [qtWeeks, setQtWeeks] = React.useState(12);
  const [qtRevisions, setQtRevisions] = React.useState(2);
  const [qtItems, setQtItems] = React.useState<QuotationDraftItem[]>([
    {
      featureName: "Pengembangan Modul Inti & Integrasi",
      description: "Arsitektur web aplikasi sesuai ruang lingkup",
      costAmount: 120_000_000,
    },
  ]);
  const [savingQt, setSavingQt] = React.useState(false);

  // 4. Penolakan PO Klien
  const [rejectPoTarget, setRejectPoTarget] = React.useState<ClientPurchaseOrderRow | null>(null);

  // 5. Dialog SoW / SPK (Lampiran A.2 & A.3)
  const [docDialogOpen, setDocDialogOpen] = React.useState(false);
  const [docType, setDocType] = React.useState<"SOW" | "SPK">("SOW");
  const [docTitle, setDocTitle] = React.useState("");
  const [docSummary, setDocSummary] = React.useState("");
  const [docSpkDraft, setDocSpkDraft] = React.useState<SpkCharterContent | null>(null);
  const [docSigned, setDocSigned] = React.useState(true);
  const [savingDoc, setSavingDoc] = React.useState(false);

  // 6. Dialog BAKP (Lampiran A.4)
  const [bakpDialogOpen, setBakpDialogOpen] = React.useState(false);
  const [bakpDate, setBakpDate] = React.useState("2026-12-01");
  const [bakpMilestoneId, setBakpMilestoneId] = React.useState("");
  const [bakpCumPct, setBakpCumPct] = React.useState(62.5);
  const [bakpBillable, setBakpBillable] = React.useState(45_000_000);
  const [bakpNotes, setBakpNotes] = React.useState("");
  const [bakpApprovedNow, setBakpApprovedNow] = React.useState(true);
  const [savingBakp, setSavingBakp] = React.useState(false);

  // 7. Dialog UAT Checklist (Lampiran A.7)
  const [uatDialogOpen, setUatDialogOpen] = React.useState(false);
  const [uatDate, setUatDate] = React.useState("2027-01-25");
  const [uatStagingUrl, setUatStagingUrl] = React.useState("https://staging.altvira.id");
  const [uatClientTester, setUatClientTester] = React.useState("");
  const [uatCompanion, setUatCompanion] = React.useState("");
  const [uatConclusion, setUatConclusion] = React.useState<UatConclusion>("accepted");
  const [uatScenarios, setUatScenarios] = React.useState<UatScenarioItem[]>([
    {
      featureName: "Otentikasi & Hak Akses",
      testScenario: "Pengujian alur masuk dan otorisasi peran pengguna",
      result: "pass",
    },
    {
      featureName: "Transaksi Utama & Laporan",
      testScenario: "Validasi perhitungan dan unduh dokumen PDF",
      result: "pass",
    },
  ]);
  const [savingUat, setSavingUat] = React.useState(false);

  // 8. Dialog BAST (wajib UAT diterima)
  const [bastDialogOpen, setBastDialogOpen] = React.useState(false);
  const [bastDate, setBastDate] = React.useState("2027-01-30");
  const [bastUatId, setBastUatId] = React.useState("");
  const [bastWarrantyDays, setBastWarrantyDays] = React.useState(30);
  const [bastSigned, setBastSigned] = React.useState(true);
  const [savingBast, setSavingBast] = React.useState(false);

  const reload = React.useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    try {
      const [prjRes, csts, comp, ws] = await Promise.all([
        listProjects(),
        listCustomers(),
        getCompanyProfile(),
        getProjectWorkspace(projectId),
      ]);
      const found = prjRes.projects.find((p) => p.id === projectId) ?? null;
      setAllProjects(prjRes.projects);
      setProject(found);
      setCustomer(
        found?.customer_id
          ? (csts.find((c) => c.id === found.customer_id) ?? null)
          : null,
      );
      setCompany(comp);
      setBundle(ws);

      setBakpMilestoneId((prev) => {
        const stillValid = ws.milestones.find((m) => m.id === prev);
        if (stillValid) return stillValid.id;
        return ws.milestones[0]?.id ?? "";
      });
      const passedUat = ws.uatList.find(
        (u) =>
          u.conclusion === "accepted" || u.conclusion === "accepted_with_notes",
      );
      setBastUatId((prev) => {
        const stillValid = ws.uatList.find(
          (u) =>
            u.id === prev &&
            (u.conclusion === "accepted" ||
              u.conclusion === "accepted_with_notes"),
        );
        if (stillValid) return stillValid.id;
        return passedUat?.id ?? "";
      });
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Gagal memuat ruang kerja dokumen proyek.",
      );
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useRealtimeSync(reload, [
    "projects",
    "quotations",
    "client_purchase_orders",
    "project_documents",
    "milestones",
    "progress_reports",
    "uat_checklists",
    "handover_reports",
    "project_progress",
    "sales_invoices",
    "receipts",
    "journals",
  ]);

  React.useEffect(() => {
    void reload();
  }, [reload]);

  function openMilestonesEditor() {
    if (!project || !bundle) return;
    if (bundle.milestones.length > 0) {
      setDraftMilestones(
        bundle.milestones.map((m) => {
          const resolvedTrigger =
            m.trigger_type === "dp" ||
            m.trigger_type === "progress" ||
            m.trigger_type === "final_settlement"
              ? m.trigger_type
              : m.is_down_payment
                ? "dp"
                : m.is_final_settlement
                  ? "final_settlement"
                  : "progress";
          return {
            name: m.name,
            triggerType: resolvedTrigger,
            targetProgressPct:
              resolvedTrigger === "progress"
                ? (m.target_progress_pct ?? m.percentage)
                : resolvedTrigger === "final_settlement"
                  ? 100
                  : null,
            isDownPayment: resolvedTrigger === "dp" || m.is_down_payment,
            isFinalSettlement:
              resolvedTrigger === "final_settlement" || m.is_final_settlement,
            percentage: m.percentage,
            amount: m.amount,
            achievementCriteria: m.achievement_criteria ?? "",
          };
        }),
      );
    } else {
      const val = project.contract_value;
      const targetCount = Math.max(1, Math.round(project.term_count || 1));

      if (targetCount === 1) {
        setDraftMilestones([
          {
            name: "Termin 1 (Pembayaran Penuh / Pelunasan)",
            triggerType: "final_settlement",
            targetProgressPct: 100,
            isDownPayment: false,
            isFinalSettlement: true,
            percentage: 100,
            amount: val,
            achievementCriteria: "UAT Diterima & BAST Ditandatangani",
          },
        ]);
      } else if (targetCount === 2) {
        const dpAmount = roundRupiah(val * 0.5);
        setDraftMilestones([
          {
            name: "Termin 1 (Uang Muka / DP)",
            triggerType: "dp",
            targetProgressPct: null,
            isDownPayment: true,
            isFinalSettlement: false,
            percentage: 50,
            amount: dpAmount,
            achievementCriteria: "Penandatanganan SPK & Verifikasi PO Klien",
          },
          {
            name: "Termin 2 (Pelunasan Akhir)",
            triggerType: "final_settlement",
            targetProgressPct: 100,
            isDownPayment: false,
            isFinalSettlement: true,
            percentage: 50,
            amount: val - dpAmount,
            achievementCriteria: "UAT Diterima & BAST Ditandatangani",
          },
        ]);
      } else if (targetCount === 3) {
        const dpAmt = roundRupiah(val * 0.25);
        const midAmt = roundRupiah(val * 0.375);
        setDraftMilestones([
          {
            name: "Termin 1 (Uang Muka / DP)",
            triggerType: "dp",
            targetProgressPct: null,
            isDownPayment: true,
            isFinalSettlement: false,
            percentage: 25,
            amount: dpAmt,
            achievementCriteria: "Penandatanganan SPK & Verifikasi PO Klien",
          },
          {
            name: "Termin 2 (Progres Pengembangan)",
            triggerType: "progress",
            targetProgressPct: 60,
            isDownPayment: false,
            isFinalSettlement: false,
            percentage: 37.5,
            amount: midAmt,
            achievementCriteria: "Progres proyek terverifikasi BAKP mencapai 60%",
          },
          {
            name: "Termin 3 (Pelunasan Akhir)",
            triggerType: "final_settlement",
            targetProgressPct: 100,
            isDownPayment: false,
            isFinalSettlement: true,
            percentage: 37.5,
            amount: val - dpAmt - midAmt,
            achievementCriteria: "UAT Diterima & BAST Ditandatangani",
          },
        ]);
      } else {
        const basePct = Number((100 / targetCount).toFixed(2));
        let runningPct = 0;
        let runningAmt = 0;
        const generated: DraftMilestone[] = [];
        for (let i = 0; i < targetCount; i += 1) {
          const isFirst = i === 0;
          const isLast = i === targetCount - 1;
          const pct = isLast ? Number((100 - runningPct).toFixed(2)) : basePct;
          const amt = isLast ? val - runningAmt : roundRupiah((val * pct) / 100);
          runningPct = Number((runningPct + pct).toFixed(2));
          runningAmt += amt;
          const stepTargetProg = isFirst
            ? null
            : isLast
              ? 100
              : Math.min(95, Math.round(((i) / (targetCount - 1)) * 100));
          generated.push({
            name: isFirst
              ? "Termin 1 (Uang Muka / DP)"
              : isLast
                ? `Termin ${i + 1} (Pelunasan Akhir)`
                : `Termin ${i + 1} (Progres Tahap ${i})`,
            triggerType: isFirst ? "dp" : isLast ? "final_settlement" : "progress",
            targetProgressPct: stepTargetProg,
            isDownPayment: isFirst,
            isFinalSettlement: isLast,
            percentage: pct,
            amount: amt,
            achievementCriteria: isFirst
              ? "Penandatanganan SPK & Verifikasi PO Klien"
              : isLast
                ? "UAT Diterima & BAST Ditandatangani"
                : `Progres proyek terverifikasi BAKP mencapai ${stepTargetProg}%`,
          });
        }
        setDraftMilestones(generated);
      }
    }
    setMsDialogOpen(true);
  }

  async function handleSaveMilestones(e: React.FormEvent) {
    e.preventDefault();
    if (!project) return;
    setSavingMs(true);
    try {
      await saveProjectMilestonesSchedule(project.id, draftMilestones);
      toast.success("Jadwal termin 100% berhasil disimpan.");
      setMsDialogOpen(false);
      await reload();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menyimpan termin.",
      );
    } finally {
      setSavingMs(false);
    }
  }

  async function handleRecordProgress(e: React.FormEvent) {
    e.preventDefault();
    if (!project) return;
    setSavingProg(true);
    try {
      await recordPeriodProjectCompletion({
        projectId: project.id,
        progressDate,
        cumulativePct,
        cumulativeRevenueOverride: useExactRevenueOverride
          ? roundRupiah(exactRevenueOverride)
          : null,
        enableAutoReverse:
          project.revenue_method === "two_term_accrual"
            ? enableAutoReverse
            : false,
      });
      toast.success(
        "Progres penyelesaian proyek dan jurnal pengakuan pendapatan berhasil diposting.",
      );
      setProgDialogOpen(false);
      await reload();
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Gagal mencatat progres penyelesaian.",
      );
    } finally {
      setSavingProg(false);
    }
  }

  async function handleCreateQuotation(e: React.FormEvent) {
    e.preventDefault();
    if (!project || !project.customer_id) {
      toast.error("Pastikan pelanggan telah dipilih pada Master Proyek.");
      return;
    }
    setSavingQt(true);
    try {
      await createQuotation({
        quotationDate: qtDate,
        validUntil: qtValidUntil,
        customerId: project.customer_id,
        projectId: project.id,
        projectTitle: project.name,
        clientNeedSummary: qtNeedSummary,
        estimatedWeeks: qtWeeks,
        revisionLimit: qtRevisions,
        items: qtItems,
      });
      toast.success("Quotation penawaran harga berhasil diterbitkan.");
      setQtDialogOpen(false);
      await reload();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menerbitkan Quotation.",
      );
    } finally {
      setSavingQt(false);
    }
  }

  async function handleCreateDoc(e: React.FormEvent) {
    e.preventDefault();
    if (!project) return;
    setSavingDoc(true);
    try {
      await createProjectDocument({
        projectId: project.id,
        docType,
        title: docTitle || `${docType}: ${project.name}`,
        summary: docSummary,
        isSigned: docSigned,
        contentJson:
          docType === "SPK" && docSpkDraft
            ? (docSpkDraft as unknown as Record<string, unknown>)
            : undefined,
      });
      toast.success(`Dokumen ${docType} berhasil direkam.`);
      setDocDialogOpen(false);
      await reload();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menyimpan dokumen proyek.",
      );
    } finally {
      setSavingDoc(false);
    }
  }

  function openBakpDialog() {
    if (!bundle) return;
    const targetMs =
      bundle.milestones.find((m) => m.id === bakpMilestoneId) ??
      bundle.milestones[0];
    if (targetMs) {
      setBakpMilestoneId(targetMs.id);
      setBakpBillable(targetMs.amount);
      if (
        targetMs.target_progress_pct != null &&
        Number(targetMs.target_progress_pct) > 0
      ) {
        setBakpCumPct(Number(targetMs.target_progress_pct));
      }
    } else {
      setBakpMilestoneId("");
      setBakpBillable(0);
    }
    setBakpDialogOpen(true);
  }

  async function handleCreateBakp(
    e: React.FormEvent,
    deliverables?: Array<{ name: string; status: string; weight_pct?: number }>,
  ) {
    e.preventDefault();
    if (!project) return;
    const validMilestone = bundle?.milestones.find(
      (m) => m.id === bakpMilestoneId,
    );
    if (!validMilestone) {
      toast.error(
        "Termin terkait belum tersedia atau tidak valid. Susun jadwal termin pada tab Termin & Progres terlebih dahulu.",
      );
      return;
    }
    setSavingBakp(true);
    try {
      await createBakpReport({
        bakpDate,
        projectId: project.id,
        milestoneId: validMilestone.id,
        cumulativePercentage: bakpCumPct,
        billableAmount: roundRupiah(bakpBillable),
        findingsNotes: bakpNotes,
        approveImmediately: bakpApprovedNow,
        deliverables,
      });
      toast.success("Berita Acara Kemajuan Pekerjaan (BAKP) berhasil dibuat.");
      setBakpDialogOpen(false);
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal membuat BAKP.");
    } finally {
      setSavingBakp(false);
    }
  }

  async function handleCreateUat(e: React.FormEvent) {
    e.preventDefault();
    if (!project) return;
    setSavingUat(true);
    try {
      await createUatChecklist({
        testDate: uatDate,
        projectId: project.id,
        stagingUrl: uatStagingUrl,
        clientTesterName: uatClientTester,
        altviraCompanionName: uatCompanion,
        conclusion: uatConclusion,
        scenarios: uatScenarios,
      });
      toast.success("Checklist UAT berhasil disimpan.");
      setUatDialogOpen(false);
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menyimpan UAT.");
    } finally {
      setSavingUat(false);
    }
  }

  async function handleCreateBast(e: React.FormEvent) {
    e.preventDefault();
    if (!project || !bastUatId) return;
    setSavingBast(true);
    try {
      await createBastHandover({
        bastDate,
        projectId: project.id,
        uatId: bastUatId,
        warrantyDays: bastWarrantyDays,
        isSigned: bastSigned,
      });
      toast.success("Berita Acara Serah Terima (BAST) berhasil diterbitkan.");
      setBastDialogOpen(false);
      await reload();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menerbitkan BAST.",
      );
    } finally {
      setSavingBast(false);
    }
  }

  // Wrapper fungsi download dokumen via project-specs-builder
  const docCtx: ProjectDocContext = { project, customer, company, bundle };

  const downloadQuotationPdf = async (q: QuotationRow) => {
    await downloadQuotationPdfHelper(q, docCtx);
  };
  const downloadQuotationWord = async (q: QuotationRow) => {
    await downloadQuotationWordHelper(q, docCtx);
  };
  const downloadProjectDocPdf = async (doc: ProjectDocumentRow) => {
    await downloadProjectDocPdfHelper(doc, docCtx);
  };
  const downloadProjectDocWord = async (doc: ProjectDocumentRow) => {
    await downloadProjectDocWordHelper(doc, docCtx);
  };
  const downloadBakpPdf = async (bakp: ProgressReportRow) => {
    await downloadBakpPdfHelper(bakp, docCtx);
  };
  const downloadBakpWord = async (bakp: ProgressReportRow) => {
    await downloadBakpWordHelper(bakp, docCtx);
  };
  const downloadUatPdf = async (uat: UatChecklistRow) => {
    await downloadUatPdfHelper(uat, docCtx);
  };
  const downloadUatWord = async (uat: UatChecklistRow) => {
    await downloadUatWordHelper(uat, docCtx);
  };
  const downloadBastPdf = async (bast: HandoverReportRow) => {
    await downloadBastPdfHelper(bast, docCtx);
  };
  const downloadBastWord = async (bast: HandoverReportRow) => {
    await downloadBastWordHelper(bast, docCtx);
  };

  // Wrapper fungsi ekspor milestones via project-milestones-export
  const milestonesExportData: ProjectMilestonesExportData = {
    project,
    customer,
    company,
    bundle,
  };

  const handleExportMilestonesExcel = async () => {
    await exportMilestonesToExcel(milestonesExportData);
  };
  const handleExportMilestonesPdf = async () => {
    await exportMilestonesToPdf(milestonesExportData);
  };
  const handleExportMilestonesCsv = async () => {
    await exportMilestonesToCsv(milestonesExportData);
  };

  const isSectionEditing = (key: SectionKey) => Boolean(editModes[key]);
  const getSelectedIds = (key: SectionKey) => selectedIdsBySection[key] ?? [];

  function setSectionEditing(key: SectionKey, enabled: boolean) {
    setEditModes((prev) => ({ ...prev, [key]: enabled }));
    if (!enabled) {
      setSelectedIdsBySection((prev) => ({ ...prev, [key]: [] }));
    }
  }

  function toggleRowSelection(
    key: SectionKey,
    id: string,
    checked: boolean | "indeterminate",
  ) {
    setSelectedIdsBySection((prev) => {
      const current = prev[key] ?? [];
      const isSelected = checked === true;
      const next = isSelected
        ? current.includes(id)
          ? current
          : [...current, id]
        : current.filter((x) => x !== id);
      return { ...prev, [key]: next };
    });
  }

  function toggleSelectAllRows(
    key: SectionKey,
    allIds: string[],
    checked: boolean | "indeterminate",
  ) {
    setSelectedIdsBySection((prev) => ({
      ...prev,
      [key]: checked === true ? [...allIds] : [],
    }));
  }

  async function handleSaveEditRecord(e: React.FormEvent) {
    e.preventDefault();
    if (!editRecord) return;
    setSavingEditRecord(true);
    try {
      if (editRecord.section === "milestones") {
        await updateProjectMilestone(editRecord.item.id, {
          name: editRecord.item.name,
          percentage: editRecord.item.percentage,
          amount: editRecord.item.amount,
          achievementCriteria: editRecord.item.achievement_criteria ?? "",
          status: editRecord.item.status,
        });
        toast.success("Termin penagihan diperbarui.");
      } else if (editRecord.section === "progress") {
        await updateProjectProgressEntry(editRecord.item.id, {
          progressDate: editRecord.item.progress_date,
          cumulativePercentage: editRecord.item.cumulative_percentage,
          cumulativeRecognizedRevenue: editRecord.item.cumulative_recognized_revenue,
          periodRecognizedRevenue: editRecord.item.period_recognized_revenue,
        });
        toast.success("Catatan progres penyelesaian diperbarui.");
      } else if (editRecord.section === "quotations") {
        await updateQuotation(editRecord.item.id, {
          quotationDate: editRecord.item.quotation_date,
          validUntil: editRecord.item.valid_until,
          projectTitle: editRecord.item.project_title,
          clientNeedSummary: editRecord.item.client_need_summary ?? "",
          estimatedWeeks: editRecord.item.estimated_weeks,
          revisionLimit: editRecord.item.revision_limit,
          totalAmount: editRecord.item.total_amount,
          status: editRecord.item.status,
        });
        toast.success(`Quotation ${editRecord.item.quotation_number} diperbarui.`);
      } else if (editRecord.section === "clientPos") {
        await updateClientPurchaseOrder(editRecord.item.id, {
          clientName: editRecord.item.client_name,
          clientCompany: editRecord.item.client_company ?? "",
          clientEmail: editRecord.item.client_email,
          poValue: editRecord.item.po_value,
          status: editRecord.item.status,
        });
        toast.success(`PO Klien ${editRecord.item.po_number} diperbarui.`);
      } else if (editRecord.section === "documents") {
        const contentObj = editRecord.item.content_json as Record<string, unknown> | null;
        await updateProjectDocument(editRecord.item.id, {
          docType: editRecord.item.doc_type === "SPK" ? "SPK" : "SOW",
          title: editRecord.item.title,
          summary: String(contentObj?.summary ?? ""),
          isSigned: editRecord.item.is_signed,
          contentJson: contentObj ?? undefined,
        });
        toast.success(`Dokumen ${editRecord.item.doc_number} diperbarui.`);
      } else if (editRecord.section === "bakp") {
        await updateBakpReport(editRecord.item.id, {
          bakpDate: editRecord.item.bakp_date,
          cumulativePercentage: editRecord.item.cumulative_percentage,
          billableAmount: editRecord.item.billable_amount,
          findingsNotes: editRecord.item.findings_notes ?? "",
          status: editRecord.item.status,
        });
        toast.success(`BAKP ${editRecord.item.bakp_number} diperbarui.`);
      } else if (editRecord.section === "uat") {
        await updateUatChecklist(editRecord.item.id, {
          testDate: editRecord.item.test_date,
          stagingUrl: editRecord.item.staging_url ?? "",
          clientTesterName: editRecord.item.client_tester_name,
          altviraCompanionName: editRecord.item.altvira_companion_name,
          conclusion: editRecord.item.conclusion,
        });
        toast.success(`Checklist UAT ${editRecord.item.uat_number} diperbarui.`);
      } else if (editRecord.section === "bast") {
        await updateBastHandover(editRecord.item.id, {
          bastDate: editRecord.item.bast_date,
          warrantyDays: editRecord.item.warranty_days,
          status: editRecord.item.status,
        });
        toast.success(`BAST ${editRecord.item.bast_number} diperbarui.`);
      }
      setEditRecord(null);
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menyimpan perubahan.");
    } finally {
      setSavingEditRecord(false);
    }
  }

  async function executeDeleteRecords() {
    if (!deleteConfirm || !project) return;
    const { section, ids } = deleteConfirm;
    if (section === "milestones") {
      await deleteProjectMilestones(project.id, ids);
    } else if (section === "progress") {
      await deleteProjectProgressEntries(ids);
    } else if (section === "quotations") {
      await deleteQuotations(ids);
    } else if (section === "clientPos") {
      await deleteClientPurchaseOrders(ids);
    } else if (section === "documents") {
      await deleteProjectDocuments(ids);
    } else if (section === "bakp") {
      await deleteBakpReports(ids);
    } else if (section === "uat") {
      await deleteUatChecklists(ids);
    } else if (section === "bast") {
      await deleteBastHandovers(ids);
    }
    toast.success(`${ids.length} data berhasil dihapus.`);
    setSelectedIdsBySection((prev) => ({ ...prev, [section]: [] }));
    setEditModes((prev) => ({ ...prev, [section]: false }));
    await reload();
  }

  const maxProgressPct = bundle
    ? bundle.progressEntries.reduce(
        (m, p) => Math.max(m, p.cumulative_percentage),
        0,
      )
    : 0;

  return {
    t,
    projectId,
    project,
    allProjects,
    customer,
    company,
    bundle,
    loading,
    activeTab,
    setActiveTab,
    isSectionEditing,
    getSelectedIds,
    setSectionEditing,
    toggleRowSelection,
    toggleSelectAllRows,
    viewModal,
    setViewModal,
    editRecord,
    setEditRecord,
    savingEditRecord,
    handleSaveEditRecord,
    deleteConfirm,
    setDeleteConfirm,
    executeDeleteRecords,
    msDialogOpen,
    setMsDialogOpen,
    draftMilestones,
    setDraftMilestones,
    savingMs,
    openMilestonesEditor,
    handleSaveMilestones,
    progDialogOpen,
    setProgDialogOpen,
    progressDate,
    setProgressDate,
    cumulativePct,
    setCumulativePct,
    useExactRevenueOverride,
    setUseExactRevenueOverride,
    exactRevenueOverride,
    setExactRevenueOverride,
    enableAutoReverse,
    setEnableAutoReverse,
    savingProg,
    handleRecordProgress,
    maxProgressPct,
    qtDialogOpen,
    setQtDialogOpen,
    qtDate,
    setQtDate,
    qtValidUntil,
    setQtValidUntil,
    qtNeedSummary,
    setQtNeedSummary,
    qtWeeks,
    setQtWeeks,
    qtRevisions,
    setQtRevisions,
    qtItems,
    setQtItems,
    savingQt,
    handleCreateQuotation,
    rejectPoTarget,
    setRejectPoTarget,
    docDialogOpen,
    setDocDialogOpen,
    docType,
    setDocType,
    docTitle,
    setDocTitle,
    docSummary,
    setDocSummary,
    docSpkDraft,
    setDocSpkDraft,
    docSigned,
    setDocSigned,
    savingDoc,
    handleCreateDoc,
    bakpDialogOpen,
    setBakpDialogOpen,
    bakpDate,
    setBakpDate,
    bakpMilestoneId,
    setBakpMilestoneId,
    bakpCumPct,
    setBakpCumPct,
    bakpBillable,
    setBakpBillable,
    bakpNotes,
    setBakpNotes,
    bakpApprovedNow,
    setBakpApprovedNow,
    savingBakp,
    openBakpDialog,
    handleCreateBakp,
    uatDialogOpen,
    setUatDialogOpen,
    uatDate,
    setUatDate,
    uatStagingUrl,
    setUatStagingUrl,
    uatClientTester,
    setUatClientTester,
    uatCompanion,
    setUatCompanion,
    uatConclusion,
    setUatConclusion,
    uatScenarios,
    setUatScenarios,
    savingUat,
    handleCreateUat,
    bastDialogOpen,
    setBastDialogOpen,
    bastDate,
    setBastDate,
    bastUatId,
    setBastUatId,
    bastWarrantyDays,
    setBastWarrantyDays,
    bastSigned,
    setBastSigned,
    savingBast,
    handleCreateBast,
    downloadQuotationPdf,
    downloadQuotationWord,
    downloadProjectDocPdf,
    downloadProjectDocWord,
    downloadBakpPdf,
    downloadBakpWord,
    downloadUatPdf,
    downloadUatWord,
    downloadBastPdf,
    downloadBastWord,
    handleExportMilestonesExcel,
    handleExportMilestonesPdf,
    handleExportMilestonesCsv,
    reload,
    verifyClientPurchaseOrder,
    approveBakpByClient,
  };
}
