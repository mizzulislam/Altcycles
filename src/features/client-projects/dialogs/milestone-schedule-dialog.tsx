import * as React from "react";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { Spinner } from "@/components/ui/empty";
import { Switch } from "@/components/ui/switch";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatRupiah, roundRupiah } from "@/lib/formatters";
import type { DraftMilestone } from "../components/project-detail-shared";

interface MilestoneScheduleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contractValue: number;
  draftMilestones: DraftMilestone[];
  setDraftMilestones: React.Dispatch<React.SetStateAction<DraftMilestone[]>>;
  saving: boolean;
  onSave: (e: React.FormEvent) => Promise<void>;
}

/**
 * Menormalkan persentase agar totalnya tepat 100% saat jumlah nominal tepat sama dengan nilai kontrak
 * (mencegah kegagalan validasi akibat selisih pembulatan 0,01% seperti 33,33 × 3 = 99,99%).
 */
function normalizePercentagesForAmounts(
  items: DraftMilestone[],
  contractValue: number,
): DraftMilestone[] {
  if (contractValue <= 0 || items.length === 0) return items;
  const totalAmt = items.reduce((s, m) => s + roundRupiah(m.amount), 0);
  const mapped = items.map((m) => ({
    ...m,
    percentage: Number(((roundRupiah(m.amount) / contractValue) * 100).toFixed(2)),
  }));
  if (totalAmt === contractValue) {
    const sumBeforeLast = mapped
      .slice(0, -1)
      .reduce((s, m) => s + m.percentage, 0);
    const lastIdx = mapped.length - 1;
    mapped[lastIdx] = {
      ...mapped[lastIdx]!,
      percentage: Number((100 - sumBeforeLast).toFixed(2)),
    };
  }
  return mapped;
}

export function MilestoneScheduleDialog({
  open,
  onOpenChange,
  contractValue,
  draftMilestones,
  setDraftMilestones,
  saving,
  onSave,
}: MilestoneScheduleDialogProps) {
  // Deteksi apakah jadwal termin saat ini menggunakan mode Berbasis Progres Proyek
  const isProgressMode = React.useMemo(
    () =>
      draftMilestones.length > 0 &&
      draftMilestones.every((m) => m.triggerType === "progress"),
    [draftMilestones],
  );

  function handleToggleProgressMode(enabled: boolean) {
    setDraftMilestones((prev) => {
      const len = prev.length;
      if (enabled) {
        return prev.map((m, idx) => {
          const isLast = idx === len - 1;
          const defaultTarget = isLast
            ? 100
            : Math.min(95, Math.round(((idx + 1) / len) * 100));
          const target =
            m.targetProgressPct && m.targetProgressPct > 0 && m.targetProgressPct <= 100
              ? m.targetProgressPct
              : defaultTarget;
          return {
            ...m,
            triggerType: "progress",
            targetProgressPct: target,
            isDownPayment: false,
            isFinalSettlement: isLast,
            name:
              m.name.includes("Uang Muka") || m.name.includes("Pelunasan")
                ? `Termin ${idx + 1} (Progres ${target}%)`
                : m.name,
            achievementCriteria: `Progres proyek mencapai ${target}% & BAKP disetujui`,
          };
        });
      }

      // Kembali ke Mode Kesepakatan Porsi (DP / Tahapan / Pelunasan Akhir)
      return prev.map((m, idx) => {
        const isFirst = idx === 0 && len > 1;
        const isLast = idx === len - 1;
        return {
          ...m,
          triggerType: isFirst ? "dp" : isLast ? "final_settlement" : "milestone",
          targetProgressPct: isLast ? 100 : null,
          isDownPayment: isFirst,
          isFinalSettlement: isLast,
          name: isFirst
            ? "Termin 1 (Uang Muka / DP)"
            : isLast
              ? len === 1
                ? "Termin 1 (Pembayaran Penuh / Pelunasan)"
                : `Termin ${idx + 1} (Pelunasan Akhir)`
              : `Termin ${idx + 1} (Progres Pengembangan)`,
          achievementCriteria: isFirst
            ? "Penandatanganan SPK & Verifikasi PO Klien"
            : isLast
              ? "UAT Diterima & BAST Ditandatangani"
              : `Persetujuan BAKP Tahap ${idx}`,
        };
      });
    });
  }

  const sumDraftMsPct = React.useMemo(
    () =>
      Number(
        draftMilestones
          .reduce(
            (sum, m) => sum + (Number.isFinite(m.percentage) ? m.percentage : 0),
            0,
          )
          .toFixed(2),
      ),
    [draftMilestones],
  );

  const sumDraftMsAmt = React.useMemo(
    () =>
      draftMilestones.reduce(
        (sum, m) => sum + (Number.isFinite(m.amount) ? roundRupiah(m.amount) : 0),
        0,
      ),
    [draftMilestones],
  );

  const hasInvalidProgressTarget = React.useMemo(
    () =>
      isProgressMode &&
      draftMilestones.some(
        (m) =>
          m.targetProgressPct == null ||
          !Number.isFinite(m.targetProgressPct) ||
          m.targetProgressPct <= 0 ||
          m.targetProgressPct > 100,
      ),
    [draftMilestones, isProgressMode],
  );

  const isAmountMatched =
    contractValue <= 0 || sumDraftMsAmt === contractValue;
  const canSubmit =
    !saving &&
    sumDraftMsPct === 100 &&
    isAmountMatched &&
    !hasInvalidProgressTarget;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Susun Jadwal Termin Proyek (Wajib 100%)</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSave}>
          <FieldGroup>
            {/* Bar Nilai Kontrak + Tombol Tambah Termin (Icon Button Biru Standar) */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-muted/25 dark:bg-[var(--field-bg)] px-3.5 py-2.5">
              <span className="text-xs text-muted-foreground leading-relaxed">
                Total nilai kontrak proyek:{" "}
                <strong className="text-foreground tabular-nums">
                  {formatRupiah(contractValue)}
                </strong>
              </span>
              <ActionTooltip content="Tambah Termin">
                <Button
                  type="button"
                  size="icon"
                  onClick={() =>
                    setDraftMilestones((prev) => {
                      const nextIdx = prev.length + 1;
                      if (isProgressMode) {
                        return [
                          ...prev,
                          {
                            name: `Termin ${nextIdx} (Progres 100%)`,
                            triggerType: "progress",
                            targetProgressPct: 100,
                            isDownPayment: false,
                            isFinalSettlement: true,
                            percentage: 0,
                            amount: 0,
                            achievementCriteria:
                              "Progres proyek mencapai 100% & BAKP disetujui",
                          },
                        ];
                      }
                      return [
                        ...prev,
                        {
                          name: `Termin ${nextIdx}`,
                          triggerType: "milestone",
                          targetProgressPct: null,
                          isDownPayment: false,
                          isFinalSettlement: false,
                          percentage: 0,
                          amount: 0,
                          achievementCriteria: "",
                        },
                      ];
                    })
                  }
                  className="size-8 rounded-lg shrink-0 cursor-pointer shadow-2xs font-semibold"
                  aria-label="Tambah Termin"
                >
                  <PlusIcon className="size-4" />
                  <span className="sr-only">Tambah Termin</span>
                </Button>
              </ActionTooltip>
            </div>

            {/* Toggle Pembeda Jenis Termin: Kesepakatan Porsi vs Progres Proyek */}
            <div className="flex items-center justify-between gap-4 rounded-xl border border-border/70 bg-muted/15 px-3.5 py-2.5">
              <div className="space-y-0.5 min-w-0">
                <label
                  htmlFor="sw-milestone-progress-mode"
                  className="text-xs font-semibold text-foreground cursor-pointer block"
                >
                  Termin Berdasarkan Progres Proyek
                </label>
                <p className="text-[11px] text-muted-foreground leading-snug">
                  {isProgressMode
                    ? "Aktif: Tagihan dipicu saat target progres proyek (%) tercapai dengan nominal sesuai kesepakatan."
                    : "Nonaktif: Pembagian termin berdasarkan kesepakatan porsi pembayaran (%) dari total nilai kontrak."}
                </p>
              </div>
              <Switch
                id="sw-milestone-progress-mode"
                checked={isProgressMode}
                onCheckedChange={handleToggleProgressMode}
              />
            </div>

            {/* Daftar Baris Termin — 1 Baris Ringkas per Termin */}
            <div className="flex max-h-72 flex-col gap-2.5 overflow-y-auto pr-1">
              {draftMilestones.map((ms, idx) => (
                <div
                  key={idx}
                  className="grid items-end gap-3 rounded-xl border border-border/70 bg-muted/15 p-3.5 sm:grid-cols-12"
                >
                  {/* Kolom 1: Nama Termin */}
                  <div
                    className={
                      isProgressMode
                        ? "sm:col-span-3 space-y-1.5"
                        : "sm:col-span-4 space-y-1.5"
                    }
                  >
                    <span className="text-[11px] font-medium text-muted-foreground block">
                      Nama Termin #{idx + 1}
                    </span>
                    <Input
                      placeholder={
                        isProgressMode
                          ? `Termin ${idx + 1} (Progres 40%)`
                          : "Contoh: Termin 1 (DP)"
                      }
                      value={ms.name}
                      onChange={(e) =>
                        setDraftMilestones((prev) =>
                          prev.map((x, i) =>
                            i === idx ? { ...x, name: e.target.value } : x,
                          ),
                        )
                      }
                    />
                  </div>

                  {/* Kolom 2: Porsi (%) [Mode Kesepakatan] ATAU Target Progres (%) [Mode Progres] */}
                  {isProgressMode ? (
                    <div className="sm:col-span-2 space-y-1.5">
                      <span className="text-[11px] font-medium text-muted-foreground block">
                        Progres (%)
                      </span>
                      <NumberInput
                        allowDecimal
                        maxDecimals={2}
                        min={1}
                        max={100}
                        placeholder="Mis. 40"
                        value={ms.targetProgressPct ?? 0}
                        onValueChange={(targetPct) => {
                          setDraftMilestones((prev) =>
                            prev.map((x, i) => {
                              if (i !== idx) return x;
                              const autoCriteria =
                                !x.achievementCriteria.trim() ||
                                x.achievementCriteria.startsWith("Progres proyek");
                              return {
                                ...x,
                                targetProgressPct: targetPct,
                                achievementCriteria: autoCriteria
                                  ? `Progres proyek mencapai ${targetPct}% & BAKP disetujui`
                                  : x.achievementCriteria,
                              };
                            }),
                          );
                        }}
                      />
                    </div>
                  ) : (
                    <div className="sm:col-span-2 space-y-1.5">
                      <span className="text-[11px] font-medium text-muted-foreground block">
                        Porsi (%)
                      </span>
                      <NumberInput
                        allowDecimal
                        maxDecimals={2}
                        min={0}
                        max={100}
                        placeholder="%"
                        value={ms.percentage}
                        onValueChange={(pct) => {
                          setDraftMilestones((prev) =>
                            prev.map((x, i) =>
                              i === idx
                                ? {
                                    ...x,
                                    percentage: pct,
                                    amount: roundRupiah(
                                      (contractValue * pct) / 100,
                                    ),
                                  }
                                : x,
                            ),
                          );
                        }}
                      />
                    </div>
                  )}

                  {/* Kolom 3: Nominal (Rp) */}
                  <div className="sm:col-span-3 space-y-1.5">
                    <span className="text-[11px] font-medium text-muted-foreground block tabular-nums">
                      {isProgressMode
                        ? `Nominal (Rp) - ${ms.percentage}%`
                        : "Nominal (Rp)"}
                    </span>
                    <NumberInput
                      allowDecimal={false}
                      min={0}
                      placeholder="Nominal Rp"
                      value={ms.amount}
                      onValueChange={(amount) =>
                        setDraftMilestones((prev) => {
                          const updated = prev.map((x, i) =>
                            i === idx ? { ...x, amount } : x,
                          );
                          return normalizePercentagesForAmounts(
                            updated,
                            contractValue,
                          );
                        })
                      }
                    />
                  </div>

                  {/* Kolom 4: Kriteria Pencapaian + Hapus Baris */}
                  <div
                    className={
                      isProgressMode
                        ? "sm:col-span-4 space-y-1.5"
                        : "sm:col-span-3 space-y-1.5"
                    }
                  >
                    <span className="text-[11px] font-medium text-muted-foreground block">
                      Kriteria Pencapaian
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Input
                        placeholder={
                          isProgressMode
                            ? "Progres proyek & BAKP disetujui"
                            : "Contoh: BAKP Disetujui"
                        }
                        value={ms.achievementCriteria}
                        onChange={(e) =>
                          setDraftMilestones((prev) =>
                            prev.map((x, i) =>
                              i === idx
                                ? { ...x, achievementCriteria: e.target.value }
                                : x,
                            ),
                          )
                        }
                      />
                      {draftMilestones.length > 1 ? (
                        <ActionTooltip content="Hapus Baris Termin">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            title="Hapus Baris Termin"
                            className="size-9 shrink-0 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                            onClick={() =>
                              setDraftMilestones((prev) =>
                                prev.filter((_, i) => i !== idx),
                              )
                            }
                          >
                            <Trash2Icon className="size-4" />
                            <span className="sr-only">Hapus Baris Termin</span>
                          </Button>
                        </ActionTooltip>
                      ) : null}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Ringkasan Total */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold pt-1">
              <div className="flex flex-wrap items-center gap-2 tabular-nums">
                <span>
                  {isProgressMode
                    ? `Total Tagihan: ${formatRupiah(sumDraftMsAmt)}`
                    : `Total Persentase: ${sumDraftMsPct}%`}
                </span>
                <span className="text-muted-foreground font-normal">
                  {isProgressMode
                    ? `(${sumDraftMsPct}%)`
                    : `(${formatRupiah(sumDraftMsAmt)})`}
                </span>
              </div>
              <StatusBadge
                tone={canSubmit || (!saving && sumDraftMsPct === 100 && isAmountMatched && !hasInvalidProgressTarget) ? "success" : "destructive"}
                label={
                  hasInvalidProgressTarget
                    ? "Target Progres Wajib 1-100%"
                    : !isAmountMatched
                      ? `Total Wajib ${formatRupiah(contractValue)}`
                      : sumDraftMsPct === 100
                        ? "Tepat 100%"
                        : "Wajib 100%"
                }
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                className="hover:bg-destructive/10 hover:text-destructive hover:border-destructive/30 cursor-pointer"
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={!canSubmit}
                className="cursor-pointer"
              >
                {saving ? <Spinner data-icon="inline-start" /> : null}
                Simpan Jadwal Termin
              </Button>
            </DialogFooter>
          </FieldGroup>
        </form>
      </DialogContent>
    </Dialog>
  );
}
