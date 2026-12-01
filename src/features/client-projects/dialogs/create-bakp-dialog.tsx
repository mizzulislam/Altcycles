import * as React from "react";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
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
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { formatRupiah } from "@/lib/formatters";
import type { MilestoneRow } from "@/types/database.types";

export interface BakpDeliverableDraft {
  name: string;
  weightPct: number;
  completed: boolean;
}

interface CreateBakpDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  milestones: MilestoneRow[];
  bakpDate: string;
  setBakpDate: (val: string) => void;
  bakpMilestoneId: string;
  setBakpMilestoneId: (val: string) => void;
  bakpCumPct: number;
  setBakpCumPct: (val: number) => void;
  bakpBillable: number;
  setBakpBillable: (val: number) => void;
  bakpNotes: string;
  setBakpNotes: (val: string) => void;
  bakpApprovedNow: boolean;
  setBakpApprovedNow: (val: boolean) => void;
  saving: boolean;
  onSave: (
    e: React.FormEvent,
    deliverables?: Array<{ name: string; status: string; weight_pct?: number }>,
  ) => Promise<void>;
}

export function CreateBakpDialog({
  open,
  onOpenChange,
  milestones,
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
  saving,
  onSave,
}: CreateBakpDialogProps) {
  const [deliverables, setDeliverables] = React.useState<BakpDeliverableDraft[]>([]);

  React.useEffect(() => {
    if (!open) {
      setDeliverables([]);
    }
  }, [open]);

  const recalcFromDeliverables = React.useCallback(
    (nextList: BakpDeliverableDraft[]) => {
      if (nextList.length === 0) return;
      const doneSum = nextList.reduce(
        (sum, d) => sum + (d.completed && Number.isFinite(d.weightPct) ? d.weightPct : 0),
        0,
      );
      const clamped = Math.max(0, Math.min(100, Number(doneSum.toFixed(2))));
      setBakpCumPct(clamped);
    },
    [setBakpCumPct],
  );

  const handleAddDeliverable = () => {
    const next: BakpDeliverableDraft[] = [
      ...deliverables,
      { name: "", weightPct: 20, completed: true },
    ];
    setDeliverables(next);
    recalcFromDeliverables(next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    const cleaned = deliverables
      .filter((d) => d.name.trim().length > 0)
      .map((d) => ({
        name: d.name.trim(),
        weight_pct: d.weightPct,
        status: d.completed ? "Selesai" : "Berjalan",
      }));
    await onSave(e, cleaned.length > 0 ? cleaned : undefined);
  };

  const totalWeight = Number(
    deliverables.reduce((s, d) => s + (Number.isFinite(d.weightPct) ? d.weightPct : 0), 0).toFixed(2),
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Buat Berita Acara Kemajuan Pekerjaan (BAKP)</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit}>
          <FieldGroup>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="bakp-date" required>Tanggal BAKP</FieldLabel>
                <DatePicker
                  id="bakp-date"
                  required
                  value={bakpDate}
                  onChange={setBakpDate}
                />
              </Field>
              <Field>
                <FieldLabel required>Termin Terkait</FieldLabel>
                {milestones.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-amber-500/40 bg-amber-500/5 px-3 py-2.5 text-xs text-amber-600 dark:text-amber-400">
                    Jadwal termin belum disusun. Silakan susun termin terlebih dahulu pada tab Termin &amp; Progres.
                  </p>
                ) : (
                  <Select
                    value={bakpMilestoneId}
                    onValueChange={(id) => {
                      setBakpMilestoneId(id);
                      const found = milestones.find((m) => m.id === id);
                      if (found) {
                        setBakpBillable(found.amount);
                        if (
                          found.target_progress_pct != null &&
                          Number(found.target_progress_pct) > 0
                        ) {
                          setBakpCumPct(Number(found.target_progress_pct));
                        }
                      }
                    }}
                  >
                    <SelectTrigger className="h-9 rounded-xl text-xs sm:text-sm">
                      <SelectValue placeholder="Pilih termin" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {milestones.map((m) => (
                          <SelectItem key={m.id} value={m.id}>
                            {m.name} ({formatRupiah(m.amount)}
                            {m.target_progress_pct != null
                              ? ` - Target ${m.target_progress_pct}%`
                              : ""}
                            )
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                )}
              </Field>
            </div>

            {/* Checklist Bobot Deliverable Opsional untuk hitung progres objektif */}
            <div className="rounded-xl border border-border/70 bg-muted/15 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <p className="text-xs font-semibold text-foreground">
                    Rincian Bobot Deliverable SoW (Opsional)
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Tambahkan item pekerjaan beserta bobot (%) agar capaian kumulatif terhitung otomatis dari item selesai.
                  </p>
                </div>
                <ActionTooltip content="Tambah Deliverable">
                  <Button
                    type="button"
                    size="icon"
                    onClick={handleAddDeliverable}
                    className="size-8 rounded-lg shrink-0 cursor-pointer shadow-2xs font-semibold"
                    aria-label="Tambah Deliverable"
                  >
                    <PlusIcon className="size-4" />
                    <span className="sr-only">Tambah Deliverable</span>
                  </Button>
                </ActionTooltip>
              </div>

              {deliverables.length > 0 ? (
                <div className="flex flex-col gap-2 max-h-40 overflow-y-auto pr-1">
                  {deliverables.map((item, idx) => (
                    <div
                      key={idx}
                      className="grid items-center gap-2 sm:grid-cols-12"
                    >
                      <div className="sm:col-span-1 flex items-center justify-center">
                        <Checkbox
                          checked={item.completed}
                          onCheckedChange={(checked) => {
                            const next = deliverables.map((x, i) =>
                              i === idx ? { ...x, completed: checked === true } : x,
                            );
                            setDeliverables(next);
                            recalcFromDeliverables(next);
                          }}
                          aria-label={`Tandai selesai deliverable #${idx + 1}`}
                        />
                      </div>
                      <div className="sm:col-span-7">
                        <Input
                          placeholder={`Nama fitur / deliverable #${idx + 1}`}
                          value={item.name}
                          onChange={(e) =>
                            setDeliverables((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, name: e.target.value } : x,
                              ),
                            )
                          }
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <NumberInput
                          allowDecimal
                          maxDecimals={2}
                          min={0}
                          max={100}
                          placeholder="Bobot %"
                          value={item.weightPct}
                          onValueChange={(w) => {
                            const next = deliverables.map((x, i) =>
                              i === idx ? { ...x, weightPct: w } : x,
                            );
                            setDeliverables(next);
                            recalcFromDeliverables(next);
                          }}
                        />
                      </div>
                      <div className="sm:col-span-1 flex justify-end">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          title="Hapus Baris Deliverable"
                          className="size-8 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                          onClick={() => {
                            const next = deliverables.filter((_, i) => i !== idx);
                            setDeliverables(next);
                            recalcFromDeliverables(next);
                          }}
                        >
                          <Trash2Icon className="size-4" />
                          <span className="sr-only">Hapus Baris Deliverable</span>
                        </Button>
                      </div>
                    </div>
                  ))}
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1 tabular-nums">
                    <span>Total bobot item: {totalWeight}%</span>
                    <span>Selesai (tercentang): {bakpCumPct}%</span>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="bakp-pct" required>Capaian Kumulatif (%)</FieldLabel>
                <NumberInput
                  id="bakp-pct"
                  allowDecimal
                  maxDecimals={2}
                  min={0}
                  max={100}
                  value={bakpCumPct}
                  onValueChange={setBakpCumPct}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="bakp-amt" required>
                  Nilai Tagihan Termin (Rp)
                </FieldLabel>
                <NumberInput
                  id="bakp-amt"
                  allowDecimal={false}
                  min={0}
                  value={bakpBillable}
                  onValueChange={setBakpBillable}
                />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="bakp-notes">Catatan Pemeriksaan</FieldLabel>
              <Textarea
                id="bakp-notes"
                value={bakpNotes}
                onChange={(e) => setBakpNotes(e.target.value)}
              />
            </Field>
            <Field orientation="horizontal">
              <FieldLabel htmlFor="bakp-app">
                Telah Disetujui Klien
              </FieldLabel>
              <Switch
                id="bakp-app"
                checked={bakpApprovedNow}
                onCheckedChange={setBakpApprovedNow}
              />
            </Field>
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
                disabled={saving || milestones.length === 0}
                className="cursor-pointer"
              >
                {saving ? <Spinner data-icon="inline-start" /> : null}
                Simpan BAKP
              </Button>
            </DialogFooter>
          </FieldGroup>
        </form>
      </DialogContent>
    </Dialog>
  );
}
