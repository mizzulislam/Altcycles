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
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/empty";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatRupiah, roundRupiah } from "@/lib/formatters";
import type { MilestoneTriggerType } from "@/types/database.types";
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

function getDefaultCriteriaForTrigger(
  triggerType: MilestoneTriggerType,
  targetProgressPct: number | null,
): string {
  if (triggerType === "dp") {
    return "Penandatanganan SPK & Verifikasi PO Klien";
  }
  if (triggerType === "final_settlement") {
    return "UAT Diterima & BAST Ditandatangani";
  }
  if (targetProgressPct != null && targetProgressPct > 0) {
    return `Progres proyek terverifikasi BAKP mencapai ${targetProgressPct}%`;
  }
  return "Persetujuan BAKP Tahap Progres";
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
      draftMilestones.some(
        (m) =>
          m.triggerType === "progress" &&
          (m.targetProgressPct == null ||
            !Number.isFinite(m.targetProgressPct) ||
            m.targetProgressPct <= 0 ||
            m.targetProgressPct > 100),
      ),
    [draftMilestones],
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Susun Jadwal Termin Proyek (Wajib 100%)</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSave}>
          <FieldGroup>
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
                    setDraftMilestones((prev) => [
                      ...prev,
                      {
                        name: `Termin ${prev.length + 1} (Progres Proyek)`,
                        triggerType: "progress",
                        targetProgressPct: 50,
                        isDownPayment: false,
                        isFinalSettlement: false,
                        percentage: 0,
                        amount: 0,
                        achievementCriteria:
                          "Progres proyek terverifikasi BAKP mencapai 50%",
                      },
                    ])
                  }
                  className="size-8 rounded-lg shrink-0 cursor-pointer shadow-2xs font-semibold"
                  aria-label="Tambah Termin"
                >
                  <PlusIcon className="size-4" />
                  <span className="sr-only">Tambah Termin</span>
                </Button>
              </ActionTooltip>
            </div>

            <div className="flex max-h-[340px] flex-col gap-3 overflow-y-auto pr-1">
              {draftMilestones.map((ms, idx) => {
                const isProgressTrigger = ms.triggerType === "progress";
                return (
                  <div
                    key={idx}
                    className="flex flex-col gap-3 rounded-xl border border-border/70 bg-muted/15 p-3.5"
                  >
                    {/* Baris 1: Nama Termin, Jenis Pemicu, Target Progres (%), Hapus */}
                    <div className="grid items-end gap-3 sm:grid-cols-12">
                      <div className="sm:col-span-5 space-y-1.5">
                        <span className="text-[11px] font-medium text-muted-foreground block">
                          Nama Termin #{idx + 1}
                        </span>
                        <Input
                          placeholder="Contoh: Termin 1 (Progres 40%)"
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

                      <div className="sm:col-span-4 space-y-1.5">
                        <span className="text-[11px] font-medium text-muted-foreground block">
                          Jenis Pemicu Termin
                        </span>
                        <Select
                          value={
                            ms.triggerType === "milestone"
                              ? "progress"
                              : ms.triggerType
                          }
                          onValueChange={(nextType) => {
                            const typed = nextType as MilestoneTriggerType;
                            setDraftMilestones((prev) =>
                              prev.map((x, i) => {
                                if (i !== idx) return x;
                                const nextTarget =
                                  typed === "progress"
                                    ? (x.targetProgressPct && x.targetProgressPct > 0
                                        ? x.targetProgressPct
                                        : 50)
                                    : typed === "final_settlement"
                                      ? 100
                                      : null;
                                const shouldRefreshCriteria =
                                  !x.achievementCriteria.trim() ||
                                  x.achievementCriteria.startsWith("Penandatanganan SPK") ||
                                  x.achievementCriteria.startsWith("Persetujuan BAKP") ||
                                  x.achievementCriteria.startsWith("Progres proyek terverifikasi") ||
                                  x.achievementCriteria.startsWith("UAT Diterima");
                                return {
                                  ...x,
                                  triggerType: typed,
                                  targetProgressPct: nextTarget,
                                  isDownPayment: typed === "dp",
                                  isFinalSettlement: typed === "final_settlement",
                                  achievementCriteria: shouldRefreshCriteria
                                    ? getDefaultCriteriaForTrigger(typed, nextTarget)
                                    : x.achievementCriteria,
                                };
                              }),
                            );
                          }}
                        >
                          <SelectTrigger className="h-9 rounded-xl text-xs sm:text-sm">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              <SelectItem value="dp">Uang Muka (DP)</SelectItem>
                              <SelectItem value="progress">Progres Proyek</SelectItem>
                              <SelectItem value="final_settlement">
                                Pelunasan Akhir (BAST)
                              </SelectItem>
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="sm:col-span-3 space-y-1.5">
                        <span className="text-[11px] font-medium text-muted-foreground block">
                          Target Progres (%)
                        </span>
                        <div className="flex items-center gap-1.5">
                          {isProgressTrigger ? (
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
                                    const autoUpdateCriteria =
                                      !x.achievementCriteria.trim() ||
                                      x.achievementCriteria.startsWith(
                                        "Progres proyek terverifikasi",
                                      ) ||
                                      x.achievementCriteria.startsWith(
                                        "Persetujuan BAKP",
                                      );
                                    return {
                                      ...x,
                                      targetProgressPct: targetPct,
                                      achievementCriteria: autoUpdateCriteria
                                        ? getDefaultCriteriaForTrigger(
                                            "progress",
                                            targetPct,
                                          )
                                        : x.achievementCriteria,
                                    };
                                  }),
                                );
                              }}
                            />
                          ) : (
                            <Input
                              disabled
                              readOnly
                              tabIndex={-1}
                              value={
                                ms.triggerType === "final_settlement" ? "100%" : "-"
                              }
                              onMouseDown={(e) => e.preventDefault()}
                              onFocus={(e) => e.currentTarget.blur()}
                              className="h-9 rounded-xl bg-muted/40 border-border/60 text-muted-foreground tabular-nums text-center disabled:opacity-100 caret-transparent select-none cursor-not-allowed focus-visible:ring-0"
                            />
                          )}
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

                    {/* Baris 2: Porsi (%), Nominal (Rp), Kriteria Pencapaian */}
                    <div className="grid items-end gap-3 sm:grid-cols-12">
                      <div className="sm:col-span-3 space-y-1.5">
                        <span className="text-[11px] font-medium text-muted-foreground block">
                          Porsi Bayar (%)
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

                      <div className="sm:col-span-4 space-y-1.5">
                        <span className="text-[11px] font-medium text-muted-foreground block">
                          Nominal Tagihan (Rp)
                        </span>
                        <NumberInput
                          allowDecimal={false}
                          min={0}
                          placeholder="Nominal Rp"
                          value={ms.amount}
                          onValueChange={(amount) =>
                            setDraftMilestones((prev) =>
                              prev.map((x, i) =>
                                i === idx
                                  ? {
                                      ...x,
                                      amount,
                                      percentage:
                                        contractValue > 0
                                          ? Number(
                                              (
                                                (amount / contractValue) *
                                                100
                                              ).toFixed(2),
                                            )
                                          : x.percentage,
                                    }
                                  : x,
                              ),
                            )
                          }
                        />
                      </div>

                      <div className="sm:col-span-5 space-y-1.5">
                        <span className="text-[11px] font-medium text-muted-foreground block">
                          Kriteria Pencapaian
                        </span>
                        <Input
                          placeholder="Contoh: Progres proyek mencapai 40% & BAKP disetujui"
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
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold pt-1">
              <div className="flex flex-wrap items-center gap-3 tabular-nums">
                <span>Total Porsi: {sumDraftMsPct}%</span>
                <span className="text-muted-foreground font-normal">
                  ({formatRupiah(sumDraftMsAmt)})
                </span>
              </div>
              <StatusBadge
                tone={
                  sumDraftMsPct === 100 && !hasInvalidProgressTarget
                    ? "success"
                    : "destructive"
                }
                label={
                  hasInvalidProgressTarget
                    ? "Target Progres Wajib 1-100%"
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
                disabled={saving || sumDraftMsPct !== 100 || hasInvalidProgressTarget}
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
