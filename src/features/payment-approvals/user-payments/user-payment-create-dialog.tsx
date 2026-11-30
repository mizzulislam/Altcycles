import * as React from "react";
import { ChevronDownIcon, FileTextIcon, InfoIcon, PlusIcon, UploadCloudIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { ModalFooterAction } from "@/components/patterns";
import { ChartTypeSwitcher } from "@/components/shared/dashboard-charts";
import {
  GoogleDriveIcon,
  GoogleDrivePickerDialog,
  type GoogleDriveSelectResult,
} from "@/components/shared/google-drive-picker-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formatFriendlyErrorMessage } from "@/lib/error-utils";
import { formatRupiah } from "@/lib/formatters";
import {
  createAndSubmitPaymentRequest,
  getProjectBudgetComparison,
} from "@/lib/operations-service";
import { listVendors, saveVendor } from "@/lib/services/master-data-service";
import type {
  AccountRow,
  ProjectRow,
  PurchaseOrderRow,
  VendorRow,
} from "@/types/database.types";
import { getFriendlyExpenseCategory } from "./user-payments-types";

export interface UserPaymentCreateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projects: ProjectRow[];
  expenseAccounts: AccountRow[];
  myPos: PurchaseOrderRow[];
  vendors?: VendorRow[];
  onSuccess: () => Promise<void>;
  t: (key: string, optionsOrFallback?: string | Record<string, unknown>, fallback?: string) => string;
}

export function UserPaymentCreateDialog({
  open,
  onOpenChange,
  projects,
  expenseAccounts,
  myPos,
  vendors: propVendors,
  onSuccess,
  t,
}: UserPaymentCreateDialogProps) {
  const [purpose, setPurpose] = React.useState("");

  // Data Master Vendor
  const [internalVendors, setInternalVendors] = React.useState<VendorRow[]>(propVendors ?? []);
  const [selectedVendorId, setSelectedVendorId] = React.useState<string>("");
  const [vendorName, setVendorName] = React.useState("");
  const [contactName, setContactName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [bankName, setBankName] = React.useState("");
  const [bankAccountNumber, setBankAccountNumber] = React.useState("");
  const [address, setAddress] = React.useState("");

  const [vendorDropdownOpen, setVendorDropdownOpen] = React.useState(false);
  const [isTypingCustomVendor, setIsTypingCustomVendor] = React.useState(false);
  const vendorDropdownRef = React.useRef<HTMLDivElement | null>(null);
  const customVendorInputRef = React.useRef<HTMLInputElement | null>(null);

  const [amount, setAmount] = React.useState(0);
  const [projectId, setProjectId] = React.useState("");
  const [expenseAccountId, setExpenseAccountId] = React.useState("");
  const [poId, setPoId] = React.useState("none");
  const [proofSource, setProofSource] = React.useState<"local" | "gdrive">("local");
  const [proofFile, setProofFile] = React.useState<File | null>(null);
  const [gdriveProof, setGdriveProof] = React.useState<GoogleDriveSelectResult | null>(null);
  const [drivePickerOpen, setDrivePickerOpen] = React.useState(false);
  const [budgetRemaining, setBudgetRemaining] = React.useState<number | null>(null);
  const [ackWarning, setAckWarning] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const localFileInputRef = React.useRef<HTMLInputElement | null>(null);

  // Sync propVendors or fetch vendors when dialog opens
  React.useEffect(() => {
    if (propVendors && propVendors.length > 0) {
      setInternalVendors(propVendors);
    } else if (open) {
      void listVendors()
        .then((vnds) => setInternalVendors(vnds))
        .catch(() => {});
    }
  }, [propVendors, open]);

  // Click outside listener for vendor dropdown
  React.useEffect(() => {
    if (!vendorDropdownOpen) return;
    function handleClickOutside(e: MouseEvent) {
      if (
        vendorDropdownRef.current &&
        !vendorDropdownRef.current.contains(e.target as Node)
      ) {
        setVendorDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [vendorDropdownOpen]);

  // Focus custom vendor input when toggled
  React.useEffect(() => {
    if (isTypingCustomVendor && vendorDropdownOpen) {
      setTimeout(() => {
        customVendorInputRef.current?.focus();
      }, 50);
    }
  }, [isTypingCustomVendor, vendorDropdownOpen]);

  // Autofill when a PO is selected
  React.useEffect(() => {
    if (poId && poId !== "none") {
      const selectedPo = myPos.find((p) => p.id === poId);
      if (selectedPo) {
        const matchingVendor = internalVendors.find((v) => v.id === selectedPo.vendor_id);
        if (matchingVendor) {
          setSelectedVendorId(matchingVendor.id);
          setVendorName(matchingVendor.name);
          setContactName(matchingVendor.contact_name ?? "");
          setEmail(matchingVendor.email ?? "");
          setPhone(matchingVendor.phone ?? "");
          setBankName(matchingVendor.bank_name ?? "");
          setBankAccountNumber(matchingVendor.bank_account_number ?? "");
          setAddress(matchingVendor.address ?? "");
          setIsTypingCustomVendor(false);
        }
        if (selectedPo.project_id) {
          setProjectId(selectedPo.project_id);
        }
        if (selectedPo.total_amount) {
          setAmount(selectedPo.total_amount);
        }
      }
    }
  }, [poId, myPos, internalVendors]);

  // Initialize defaults when lists become available
  React.useEffect(() => {
    if (!projectId && projects[0]) setProjectId(projects[0].id);
    if (!expenseAccountId && expenseAccounts[0]) setExpenseAccountId(expenseAccounts[0].id);
  }, [projects, expenseAccounts, projectId, expenseAccountId]);

  React.useEffect(() => {
    if (!projectId || !expenseAccountId || !open) {
      setBudgetRemaining(null);
      return;
    }
    void getProjectBudgetComparison(projectId)
      .then((rows) => {
        const match = rows.find((r) => r.account_id === expenseAccountId);
        setBudgetRemaining(match ? match.remaining_amount : null);
      })
      .catch(() => setBudgetRemaining(null));
  }, [projectId, expenseAccountId, open]);

  const exceedsBudget =
    budgetRemaining !== null && amount > budgetRemaining;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!purpose || !purpose.trim()) {
      toast.error("Wajib mengisi keperluan pembayaran.");
      return;
    }
    if (!vendorName || !vendorName.trim()) {
      toast.error("Wajib memilih atau mengisi nama vendor / penyedia.");
      return;
    }
    if (!projectId || projectId.trim() === "" || projectId === "__empty") {
      toast.error("Wajib memilih proyek terkait terlebih dahulu.");
      return;
    }
    if (!expenseAccountId || expenseAccountId.trim() === "") {
      toast.error("Wajib memilih kategori pengeluaran terlebih dahulu.");
      return;
    }
    if (!amount || amount <= 0) {
      toast.error("Nominal pembayaran harus lebih besar dari Rp0.");
      return;
    }
    if (proofSource === "local") {
      if (!proofFile) {
        toast.error("Wajib memilih berkas lampiran bukti tagihan/invoice (PDF/JPG/PNG).");
        return;
      }
      if (proofFile.size > 5 * 1024 * 1024) {
        toast.error("Ukuran berkas bukti maksimal 5 MB.");
        return;
      }
    } else {
      if (!gdriveProof) {
        toast.error("Wajib memilih berkas lampiran dari Google Drive.");
        return;
      }
    }

    if (exceedsBudget && !ackWarning) {
      toast.error("Centang konfirmasi peringatan anggaran terlebih dahulu.");
      return;
    }
    setSubmitting(true);
    try {
      // Jika vendor baru, simpan ke master data vendors
      const isNewVendor =
        selectedVendorId === "__custom" ||
        !internalVendors.some((v) => v.id === selectedVendorId);

      if (isNewVendor) {
        let maxCodeNum = 0;
        for (const v of internalVendors) {
          const match = v.code.match(/VND-(\d+)/i);
          if (match && match[1]) {
            const n = parseInt(match[1], 10);
            if (!Number.isNaN(n) && n > maxCodeNum) maxCodeNum = n;
          }
        }
        const newCode = `VND-${String(maxCodeNum + 1).padStart(3, "0")}`;
        await saveVendor({
          code: newCode,
          name: vendorName.trim(),
          contact_name: contactName.trim() || null,
          email: email.trim() || null,
          phone: phone.trim() || null,
          bank_name: bankName.trim() || null,
          bank_account_number: bankAccountNumber.trim() || null,
          address: address.trim() || null,
          is_active: true,
        }).catch((err) => {
          console.warn("Peringatan simpan vendor baru:", err);
        });
      }

      const constructedBankInfo =
        [bankName.trim(), bankAccountNumber.trim()].filter(Boolean).join(" - ") || "-";

      const proofPayload =
        proofSource === "local" && proofFile
          ? {
              name: proofFile.name,
              mimeType: proofFile.type || "application/pdf",
              sizeBytes: proofFile.size,
              blob: proofFile,
            }
          : {
              name: gdriveProof!.customName || `Google_Drive_${gdriveProof!.fileId}.pdf`,
              mimeType: "application/pdf",
              sizeBytes: 1024,
              storagePathOverride: gdriveProof!.viewUrl || "",
            };

      const created = await createAndSubmitPaymentRequest({
        purpose,
        recipientName: vendorName.trim(),
        recipientBankInfo: constructedBankInfo,
        amount,
        projectId,
        expenseAccountId,
        poId: poId === "none" ? null : poId,
        proofFile: proofPayload,
        budgetWarningAcknowledged: ackWarning,
      });
      toast.success(
        t("approvals:submit_success", {
          number: created.request_number,
          defaultValue: `Pengajuan ${created.request_number} berhasil dikirim ke antrean Admin.`,
        }),
      );
      onOpenChange(false);
      setPurpose("");
      setSelectedVendorId("");
      setVendorName("");
      setContactName("");
      setEmail("");
      setPhone("");
      setBankName("");
      setBankAccountNumber("");
      setAddress("");
      setIsTypingCustomVendor(false);
      setAmount(0);
      setProofFile(null);
      setGdriveProof(null);
      setAckWarning(false);
      await onSuccess();
    } catch (err) {
      toast.error(
        formatFriendlyErrorMessage(
          err,
          t("approvals:submit_error", { defaultValue: "Gagal mengirim pengajuan." }),
        ),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t("approvals:modals.create_title")}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="min-w-0">
            <FieldGroup className="gap-3.5">
              <Field>
                <FieldLabel htmlFor="pa-purpose" required>{t("approvals:modals.field_purpose")}</FieldLabel>
                <Input
                  id="pa-purpose"
                  required
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  placeholder={t("approvals:modals.placeholder_purpose")}
                />
              </Field>

              {/* Master Data Vendor: Baris 1 - Nama Vendor (Dropdown + Lainnya) & PIC */}
              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel required>{t("parties:vendors.modal_name", "Nama Vendor / Penyedia")}</FieldLabel>
                  <div className="relative" ref={vendorDropdownRef}>
                    <button
                      type="button"
                      onClick={() => setVendorDropdownOpen((prev) => !prev)}
                      className="flex h-9 w-full items-center justify-between rounded-xl border border-input bg-background dark:bg-[var(--field-bg)] px-3 py-2 text-xs sm:text-sm text-foreground shadow-2xs hover:border-border transition-colors cursor-pointer text-left"
                    >
                      <span className={vendorName ? "truncate font-medium text-foreground" : "truncate text-muted-foreground"}>
                        {vendorName || t("parties:vendors.select_placeholder", "Pilih Vendor / Rekanan...")}
                      </span>
                      <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground transition-transform duration-200" />
                    </button>

                    {vendorDropdownOpen && (
                      <div className="absolute left-0 top-full z-50 mt-1 max-h-60 w-full overflow-y-auto rounded-xl border border-border/80 bg-popover p-1 shadow-lg backdrop-blur-md">
                        {internalVendors.length === 0 ? (
                          <div className="px-3 py-2 text-xs text-muted-foreground italic">
                            Belum ada master vendor terdaftar.
                          </div>
                        ) : (
                          internalVendors.map((v) => (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => {
                                setSelectedVendorId(v.id);
                                setVendorName(v.name);
                                setContactName(v.contact_name ?? "");
                                setEmail(v.email ?? "");
                                setPhone(v.phone ?? "");
                                setBankName(v.bank_name ?? "");
                                setBankAccountNumber(v.bank_account_number ?? "");
                                setAddress(v.address ?? "");
                                setIsTypingCustomVendor(false);
                                setVendorDropdownOpen(false);
                              }}
                              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs sm:text-sm cursor-pointer transition-colors ${
                                selectedVendorId === v.id
                                  ? "bg-primary text-primary-foreground font-semibold"
                                  : "text-foreground hover:bg-muted/80"
                              }`}
                            >
                              <span className="truncate">{v.name}</span>
                              <span className={`text-[11px] shrink-0 ml-2 ${selectedVendorId === v.id ? "text-primary-foreground/80" : "text-muted-foreground"}`}>
                                {v.code}
                              </span>
                            </button>
                          ))
                        )}

                        <div className="my-1 border-t border-border/60" />

                        {!isTypingCustomVendor ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setIsTypingCustomVendor(true);
                              setSelectedVendorId("__custom");
                              setVendorName("");
                              setContactName("");
                              setEmail("");
                              setPhone("");
                              setBankName("");
                              setBankAccountNumber("");
                              setAddress("");
                            }}
                            className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs sm:text-sm font-semibold text-primary hover:bg-primary/10 transition-colors cursor-pointer"
                          >
                            <PlusIcon className="size-3.5" />
                            <span>Lainnya... (Tambah Vendor Baru)</span>
                          </button>
                        ) : (
                          <div className="p-1 space-y-1" onClick={(e) => e.stopPropagation()}>
                            <div className="text-[11px] font-medium text-muted-foreground">
                              Ketik nama vendor baru:
                            </div>
                            <Input
                              ref={customVendorInputRef}
                              autoFocus
                              value={vendorName}
                              onChange={(e) => {
                                setVendorName(e.target.value);
                                setSelectedVendorId("__custom");
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  setVendorDropdownOpen(false);
                                }
                              }}
                              placeholder="Nama vendor baru..."
                              className="h-8 text-xs rounded-lg"
                            />
                            <p className="text-[10px] text-muted-foreground/80 italic">
                              Klik area di luar dropdown untuk menutup.
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </Field>

                <Field>
                  <FieldLabel htmlFor="pa-pic">{t("parties:vendors.modal_pic", "Nama Kontak / PIC")}</FieldLabel>
                  <Input
                    id="pa-pic"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Contoh: Budi Santoso"
                  />
                </Field>
              </div>

              {/* Master Data Vendor: Baris 2 - Email & Telepon */}
              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="pa-email">{t("parties:vendors.modal_email", "Email")}</FieldLabel>
                  <Input
                    id="pa-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="vendor@example.com"
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="pa-phone">{t("parties:vendors.modal_phone", "Telepon")}</FieldLabel>
                  <Input
                    id="pa-phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="08123456789"
                  />
                </Field>
              </div>

              {/* Master Data Vendor: Baris 3 - Nama Bank & Nomor Rekening */}
              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="pa-bank">{t("parties:vendors.modal_bank_name", "Nama Bank")}</FieldLabel>
                  <Input
                    id="pa-bank"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder="Contoh: BCA / Mandiri"
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="pa-acc">{t("parties:vendors.modal_account_number", "Nomor Rekening")}</FieldLabel>
                  <Input
                    id="pa-acc"
                    value={bankAccountNumber}
                    onChange={(e) => setBankAccountNumber(e.target.value)}
                    placeholder="Contoh: 1234567890"
                  />
                </Field>
              </div>

              {/* Master Data Vendor: Baris 4 - Alamat Lengkap */}
              <Field>
                <FieldLabel htmlFor="pa-addr">{t("parties:vendors.modal_address", "Alamat Lengkap")}</FieldLabel>
                <Textarea
                  id="pa-addr"
                  rows={2}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Alamat kantor atau lokasi vendor..."
                />
              </Field>

              {/* Proyek Terkait & Kategori Pengeluaran (SEJAJAR & SIMETRIS) */}
              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <div className="flex items-center gap-1.5 min-h-5">
                    <FieldLabel required>{t("approvals:modals.field_project")}</FieldLabel>
                  </div>
                  <Select value={projectId} onValueChange={setProjectId}>
                    <SelectTrigger>
                      <SelectValue placeholder={t("approvals:modals.select_project_placeholder")} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {projects.length === 0 ? (
                          <SelectItem value="__empty" disabled>
                            {t("approvals:modals.no_projects_assigned")}
                          </SelectItem>
                        ) : (
                          projects.map((p) => (
                            <SelectItem key={p.id} value={p.id}>
                              {p.name} ({p.code})
                            </SelectItem>
                          ))
                        )}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                  {projects.length === 0 && (
                    <FieldDescription className="text-amber-500/90 dark:text-amber-400">
                      {t("approvals:modals.no_projects_hint")}
                    </FieldDescription>
                  )}
                </Field>
                <Field>
                  <div className="flex items-center gap-1.5 min-h-5">
                    <FieldLabel required className="h-auto">
                      {t("approvals:modals.field_expense_category")}
                    </FieldLabel>
                    {(() => {
                      const selectedAcc = expenseAccounts.find(
                        (a) => a.id === expenseAccountId,
                      );
                      if (!selectedAcc) return null;
                      const { hint } = getFriendlyExpenseCategory(
                        selectedAcc,
                        t as (k: string) => string,
                      );
                      if (!hint) return null;
                      return (
                        <ActionTooltip
                          content={t("approvals:modals.example_prefix", { hint })}
                        >
                          <span
                            tabIndex={0}
                            role="button"
                            aria-label={t("approvals:modals.field_expense_category")}
                            className="inline-flex size-4 items-center justify-center rounded-full text-muted-foreground hover:text-primary transition-colors cursor-pointer select-none"
                          >
                            <InfoIcon className="size-3.5" />
                          </span>
                        </ActionTooltip>
                      );
                    })()}
                  </div>
                  <Select
                    value={expenseAccountId}
                    onValueChange={setExpenseAccountId}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={t("approvals:modals.placeholder_expense_category")} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {expenseAccounts.length === 0 ? (
                          <SelectItem value="__empty" disabled>
                            {t("approvals:modals.no_expense_categories")}
                          </SelectItem>
                        ) : (
                          expenseAccounts.map((a) => (
                            <SelectItem key={a.id} value={a.id}>
                              {getFriendlyExpenseCategory(a, t as (k: string) => string).label}
                            </SelectItem>
                          ))
                        )}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="pa-amt" required>{t("approvals:modals.field_amount")}</FieldLabel>
                  <NumberInput
                    id="pa-amt"
                    allowDecimal={false}
                    min={1}
                    required
                    value={amount}
                    onValueChange={setAmount}
                  />
                </Field>
                <Field>
                  <FieldLabel>{t("approvals:modals.field_link_po")}</FieldLabel>
                  <Select value={poId} onValueChange={setPoId}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value="none">{t("approvals:modals.po_none")}</SelectItem>
                        {myPos.map((po) => (
                          <SelectItem key={po.id} value={po.id}>
                            {po.po_number} ({formatRupiah(po.total_amount)})
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
              </div>

              {exceedsBudget ? (
                <Alert variant="destructive">
                  <AlertTitle>{t("approvals:modals.budget_warning_title")}</AlertTitle>
                  <AlertDescription className="flex flex-col gap-2">
                    <span>
                      {t("approvals:modals.budget_warning_desc", {
                        amount: formatRupiah(amount),
                        budget: formatRupiah(budgetRemaining ?? 0),
                      })}
                    </span>
                    <div className="flex items-center gap-2.5 text-xs font-medium">
                      <Checkbox
                        id="ack-payment-budget-warning"
                        checked={ackWarning}
                        onCheckedChange={setAckWarning}
                      />
                      <label
                        htmlFor="ack-payment-budget-warning"
                        className="cursor-pointer select-none leading-relaxed"
                      >
                        {t("approvals:modals.budget_warning_ack")}
                      </label>
                    </div>
                  </AlertDescription>
                </Alert>
              ) : null}

              <Field>
                <div className="flex items-center justify-between mb-1.5">
                  <FieldLabel required>{t("approvals:modals.field_attachments")}</FieldLabel>
                  <ChartTypeSwitcher
                    value={proofSource}
                    onChange={(val) => setProofSource(val as "local" | "gdrive")}
                    options={[
                      {
                        value: "local",
                        label: t("approvals:modals.proof_local"),
                        title: t("approvals:modals.proof_local"),
                      },
                      {
                        value: "gdrive",
                        label: t("approvals:modals.proof_gdrive"),
                        title: t("approvals:modals.proof_gdrive"),
                        icon: GoogleDriveIcon,
                      },
                    ]}
                  />
                </div>

                {proofSource === "local" ? (
                  <div className="space-y-2">
                    <input
                      id="pa-file"
                      ref={localFileInputRef}
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg"
                      className="hidden"
                      onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
                    />
                    {proofFile ? (
                      <div className="flex items-center justify-between p-3 rounded-xl border border-primary/35 dark:border-sky-500/40 bg-primary/5 dark:bg-sky-950/20 text-xs">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <FileTextIcon className="size-5 text-primary shrink-0" />
                          <div className="min-w-0">
                            <p className="font-semibold text-foreground truncate">
                              {proofFile.name}
                            </p>
                            <p className="text-[10px] text-muted-foreground truncate">
                              {(proofFile.size / 1024).toFixed(1)} KB • {proofFile.type || "Dokumen"}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => localFileInputRef.current?.click()}
                            className="text-xs h-8 rounded-xl shrink-0 cursor-pointer"
                          >
                            {t("approvals:modals.proof_gdrive_change")}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                              setProofFile(null);
                              if (localFileInputRef.current) localFileInputRef.current.value = "";
                            }}
                            className="size-8 rounded-lg text-muted-foreground hover:text-destructive cursor-pointer"
                            title="Hapus berkas"
                          >
                            <XIcon className="size-4" />
                            <span className="sr-only">Hapus berkas</span>
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => localFileInputRef.current?.click()}
                        className="w-full h-11 rounded-xl border-dashed border-2 border-primary/40 dark:border-sky-500/40 flex items-center justify-center gap-2 text-xs font-semibold hover:bg-primary/5 dark:hover:bg-sky-950/20 cursor-pointer"
                      >
                        <UploadCloudIcon className="size-4 text-primary shrink-0" />
                        <span>Pilih Berkas Bukti (PDF, PNG, JPG maks. 5MB)</span>
                      </Button>
                    )}
                    <FieldDescription>
                      {t("approvals:modals.proof_local_hint")}
                    </FieldDescription>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {gdriveProof ? (
                      <div className="flex items-center justify-between p-3 rounded-xl border border-primary/35 dark:border-sky-500/40 bg-primary/5 dark:bg-sky-950/20 text-xs">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <GoogleDriveIcon className="size-5 shrink-0" />
                          <div className="min-w-0">
                            <p className="font-semibold text-foreground truncate">
                              {gdriveProof.customName || `Berkas_Drive_${gdriveProof.fileId}`}
                            </p>
                            <a
                              href={gdriveProof.viewUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[10px] text-primary hover:underline truncate block"
                            >
                              {t("approvals:modals.proof_gdrive_view")}
                            </a>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setDrivePickerOpen(true)}
                            className="text-xs h-8 rounded-xl shrink-0 cursor-pointer"
                          >
                            {t("approvals:modals.proof_gdrive_change")}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => setGdriveProof(null)}
                            className="size-8 rounded-lg text-muted-foreground hover:text-destructive cursor-pointer"
                            title="Hapus tautan Google Drive"
                          >
                            <XIcon className="size-4" />
                            <span className="sr-only">Hapus tautan Google Drive</span>
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setDrivePickerOpen(true)}
                        className="w-full h-11 rounded-xl border-dashed border-2 border-primary/40 dark:border-sky-500/40 flex items-center justify-center gap-2 text-xs font-semibold hover:bg-primary/5 dark:hover:bg-sky-950/20 cursor-pointer"
                      >
                        <GoogleDriveIcon className="size-4" />
                        <span>{t("approvals:modals.proof_gdrive_btn")}</span>
                      </Button>
                    )}
                    <FieldDescription>
                      {t("approvals:modals.proof_gdrive_hint")}
                    </FieldDescription>
                  </div>
                )}
              </Field>

              <ModalFooterAction
                onCancel={() => onOpenChange(false)}
                saving={submitting}
                cancelLabel={t("approvals:modals.btn_cancel")}
                submitLabel={t("approvals:modals.btn_submit")}
              />
            </FieldGroup>
          </form>
        </DialogContent>
      </Dialog>

      <GoogleDrivePickerDialog
        open={drivePickerOpen}
        onOpenChange={setDrivePickerOpen}
        mode="document"
        onSelect={(res) => {
          setGdriveProof(res);
        }}
      />
    </>
  );
}
