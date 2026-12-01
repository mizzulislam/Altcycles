import * as React from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import {
  ArrowUpDownIcon,
  EyeIcon,
  Loader2Icon,
  ShieldAlertIcon,
} from "lucide-react";
import { JsonCodeView } from "@/components/shared/json-code-view";
import { StatusBadge } from "@/components/shared/status-badge";
import { SearchInput } from "@/components/patterns/search-input";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
} from "@/components/ui/card";
import { CardHeaderWithInfo } from "@/components/shared/card-header-with-info";
import { cn } from "@/lib/utils";
import { TOOLBAR_BUTTON_CLASS } from "@/components/shared/toolbar-button";
import { TablePagination } from "@/components/shared/table-pagination";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableLoadingRow,
  TableRow,
} from "@/components/ui/table";
import { getAuditLogDetail, listAuditLogsSummary } from "@/lib/data-service";
import { useRealtimeSync } from "@/lib/realtime-cache";
import { formatDateTimeID } from "@/lib/formatters";
import type { AuditLogRow } from "@/types/database.types";
import { PageHeader } from "@/components/shared/page-header";

const PAGE_SIZE_OPTIONS = [10, 20, 25, 50, 100, 250] as const;

export function AuditTrailPage() {
  const { t } = useLanguage();
  const [logs, setLogs] = React.useState<AuditLogRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [search, setSearch] = React.useState("");
  const [actionFilter, setActionFilter] = React.useState("all");
  const [sortOrder, setSortOrder] = React.useState<"desc" | "asc">("desc");
  const [pageSize, setPageSize] = React.useState<number>(20);
  const [currentPage, setCurrentPage] = React.useState<number>(1);
  const [selected, setSelected] = React.useState<AuditLogRow | null>(null);
  const [loadingDetail, setLoadingDetail] = React.useState(false);
  const selectedIdRef = React.useRef<number | null>(null);

  const deferredSearch = React.useDeferredValue(search);
  const tRef = React.useRef(t);
  tRef.current = t;

  const handleOpenCompare = React.useCallback(async (row: AuditLogRow) => {
    selectedIdRef.current = row.id;
    setSelected(row);
    setLoadingDetail(true);
    try {
      const full = await getAuditLogDetail(row.id);
      if (selectedIdRef.current === row.id && full) {
        setSelected(full);
      }
    } catch (err) {
      if (selectedIdRef.current === row.id) {
        toast.error(
          err instanceof Error
            ? err.message
            : "Gagal memuat detail perbandingan rekaman audit.",
        );
      }
    } finally {
      if (selectedIdRef.current === row.id) {
        setLoadingDetail(false);
      }
    }
  }, []);

  const loadLogs = React.useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const data = await listAuditLogsSummary(300);
      setLogs(data);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : tRef.current("settings:audit.loading", "Gagal memuat riwayat audit trail."),
      );
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadLogs(true);
  }, [loadLogs]);

  useRealtimeSync(() => loadLogs(false));

  // Pra-indeks teks pencarian & timestamp sekali saat daftar log berubah (eliminasi O(N log N) Date.parse di comparator)
  const indexedLogs = React.useMemo(
    () =>
      logs.map((row) => ({
        row,
        searchKey: `${row.entity_name} ${row.entity_id} ${row.actor_role ?? ""}`.toLowerCase(),
        createdAtMs: Date.parse(row.created_at) || 0,
      })),
    [logs],
  );

  const filtered = React.useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    const matched = indexedLogs.filter((entry) => {
      const matchText = !q || entry.searchKey.includes(q);
      const matchAction = actionFilter === "all" || entry.row.action === actionFilter;
      return matchText && matchAction;
    });

    return matched
      .sort((a, b) => {
        if (a.createdAtMs !== b.createdAtMs) {
          return sortOrder === "asc"
            ? a.createdAtMs - b.createdAtMs
            : b.createdAtMs - a.createdAtMs;
        }
        return sortOrder === "asc" ? a.row.id - b.row.id : b.row.id - a.row.id;
      })
      .map((entry) => entry.row);
  }, [indexedLogs, deferredSearch, actionFilter, sortOrder]);

  React.useEffect(() => {
    setCurrentPage(1);
  }, [deferredSearch, actionFilter, sortOrder, pageSize]);

  const totalItems = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const paginatedRows = filtered.slice(startIndex, startIndex + pageSize);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("settings:audit.title", "Jejak Audit Sistem (Audit Trail)")}
        description={t(
          "settings:audit.subtitle",
          "Telusuri catatan historis perubahan data dan aktivitas penting pengguna yang terekam permanen.",
        )}
      />

      <Card className="overflow-hidden">
        <CardHeaderWithInfo
          title={t("settings:audit.card_title", "Riwayat Aktivitas & Perubahan Data")}
          description={t("settings:audit.card_desc", "Rekaman historis seluruh aktivitas dan perubahan data sistem secara kronologis.")}
          action={
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center shrink-0">
              <SearchInput
                placeholder={t("settings:audit.search_placeholder", "Cari entitas, ID transaksi, atau pelaku...")}
                value={search}
                onChange={setSearch}
                containerClassName="w-full sm:w-64"
              />
              <Select value={actionFilter} onValueChange={setActionFilter}>
                <SelectTrigger className="w-full sm:w-48 h-9 rounded-xl text-xs sm:text-sm">
                  <SelectValue placeholder={t("settings:audit.filter_action", "Semua Tindakan")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="all">{t("settings:audit.filter_action", "Semua Tindakan")}</SelectItem>
                    <SelectItem value="INSERT">INSERT</SelectItem>
                    <SelectItem value="UPDATE">UPDATE</SelectItem>
                    <SelectItem value="DELETE">DELETE</SelectItem>
                    <SelectItem value="CLOSE_PERIOD">CLOSE_PERIOD</SelectItem>
                    <SelectItem value="REOPEN_PERIOD">REOPEN_PERIOD</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
              <ActionTooltip
                content={
                  sortOrder === "asc"
                    ? `${t("common:action.order", "Urutan:")} ${t("common:sort.ascending", "Ascending (A-Z)")}`
                    : `${t("common:action.order", "Urutan:")} ${t("common:sort.descending", "Descending (Z-A)")}`
                }
              >
                <Button
                  type="button"
                  size="icon"
                  onClick={() =>
                    setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"))
                  }
                  className={cn(TOOLBAR_BUTTON_CLASS, "cursor-pointer")}
                  aria-label={
                    sortOrder === "asc"
                      ? `${t("common:action.order", "Urutan:")} ${t("common:sort.ascending", "Ascending (A-Z)")}`
                      : `${t("common:action.order", "Urutan:")} ${t("common:sort.descending", "Descending (Z-A)")}`
                  }
                >
                  <ArrowUpDownIcon className="size-4 text-primary-foreground shrink-0" />
                  <span className="sr-only">
                    {sortOrder === "asc"
                      ? `${t("common:action.order", "Urutan:")} ${t("common:sort.ascending", "Ascending (A-Z)")}`
                      : `${t("common:action.order", "Urutan:")} ${t("common:sort.descending", "Descending (Z-A)")}`}
                  </span>
                </Button>
              </ActionTooltip>
            </div>
          }
        />
        <CardContent className="p-0">
          <Table>
              <TableHeader>
                <TableRow className="bg-muted/20 hover:bg-muted/20">
                  <TableHead className="pl-6 pr-3 max-sm:pl-3 max-sm:pr-2 text-center font-semibold whitespace-nowrap">{t("settings:audit.col_id", "ID")}</TableHead>
                  <TableHead className="px-3 max-sm:px-2 text-center font-semibold whitespace-nowrap">{t("settings:audit.col_timestamp", "Waktu Kejadian")}</TableHead>
                  <TableHead className="px-3 max-sm:px-2 text-center font-semibold whitespace-nowrap">{t("settings:audit.col_actor", "Pelaku & Peran")}</TableHead>
                  <TableHead className="px-3 max-sm:px-2 text-center font-semibold whitespace-nowrap">{t("settings:audit.col_action", "Tindakan")}</TableHead>
                  <TableHead className="px-3 max-sm:px-2 text-center font-semibold whitespace-nowrap">{t("settings:audit.col_entity", "Entitas")}</TableHead>
                  <TableHead className="px-3 max-sm:px-2 text-center font-semibold whitespace-nowrap">{t("table.code", "ID Entitas")}</TableHead>
                  <TableHead className="pl-2 pr-6 max-sm:pl-1 max-sm:pr-3 text-center font-semibold whitespace-nowrap">{t("common:table.actions", "Aksi")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableLoadingRow
                    colSpan={7}
                    message={t("settings:audit.loading", "Memuat log audit trail...")}
                  />
                ) : paginatedRows.length === 0 ? (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={7} className="p-0">
                      <div className="flex flex-col items-center justify-center py-12 px-4 text-center border-t border-dashed border-border/70 bg-muted/10">
                        <div className="flex size-12 items-center justify-center rounded-full bg-muted/60 mb-3 text-muted-foreground">
                          <ShieldAlertIcon className="size-6" />
                        </div>
                        <h3 className="text-sm font-semibold text-foreground">
                          {t("settings:audit.empty_title", "Tidak Ada Riwayat Audit")}
                        </h3>
                        <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                          {t("settings:audit.empty_desc", "Belum ada aktivitas atau mutasi data yang terekam sesuai saringan pencarian.")}
                        </p>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  paginatedRows.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="pl-6 pr-3 max-sm:pl-3 max-sm:pr-2 text-center font-mono font-semibold whitespace-nowrap">
                        #{row.id}
                      </TableCell>
                      <TableCell className="px-3 max-sm:px-2 whitespace-nowrap tabular-nums text-muted-foreground">
                        {formatDateTimeID(row.created_at)}
                      </TableCell>
                      <TableCell className="px-3 max-sm:px-2 text-center font-medium">
                        {row.actor_role ?? "sistem"}
                      </TableCell>
                      <TableCell className="px-3 max-sm:px-2 text-center whitespace-nowrap">
                        <div className="inline-flex items-center min-h-5 -my-px">
                          <StatusBadge
                            tone={
                              row.action === "REOPEN_PERIOD" ||
                              row.action === "DELETE"
                                ? "warning"
                                : "info"
                            }
                            label={row.action}
                          />
                        </div>
                      </TableCell>
                      <TableCell className="px-3 max-sm:px-2 font-mono font-medium">
                        {row.entity_name}
                      </TableCell>
                      <TableCell className="px-3 max-sm:px-2 font-mono text-muted-foreground max-w-44 truncate">
                        {row.entity_id}
                      </TableCell>
                      <TableCell className="pl-2 pr-6 max-sm:pl-1 max-sm:pr-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center -my-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => void handleOpenCompare(row)}
                          >
                            <EyeIcon className="size-3.5" />
                            <span>{t("settings:audit.btn_view_diff", "Bandingkan")}</span>
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          {!loading ? (
            <TablePagination
              currentPage={currentPage}
              pageSize={pageSize}
              totalItems={totalItems}
              onPageChange={setCurrentPage}
              onPageSizeChange={setPageSize}
              pageSizeOptions={PAGE_SIZE_OPTIONS}
            />
          ) : null}
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) {
            selectedIdRef.current = null;
            setSelected(null);
            setLoadingDetail(false);
          }
        }}
      >
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>
              {t("settings:audit.modal_diff_title", "Detail Perubahan Rekaman Data")}: #{selected?.id} — {selected?.action} ({selected?.entity_name})
            </DialogTitle>
          </DialogHeader>
          <div className="rounded-xl border border-border/70 bg-muted/25 dark:bg-[var(--field-bg)] px-3.5 py-2.5 text-xs text-muted-foreground">
            {t("settings:audit.col_timestamp", "Waktu")}:{" "}
            <span className="font-semibold text-foreground">
              {formatDateTimeID(selected?.created_at)}
            </span>{" "}
            - {t("settings:audit.col_actor", "Pelaku")}:{" "}
            <span className="font-semibold text-foreground">
              {selected?.actor_role ?? "sistem"} ({selected?.actor_id ?? "-"})
            </span>
          </div>
          {loadingDetail ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
              <Loader2Icon className="size-4 animate-spin text-primary" />
              <span>Memuat rincian data perbandingan...</span>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-1.5">
                <p className="text-xs font-semibold text-muted-foreground">
                  {t("settings:audit.modal_before", "Data Sebelum Perubahan (Old State)")}
                </p>
                <JsonCodeView
                  data={selected?.old_data}
                  compareWith={selected?.new_data}
                  diffTone="removed"
                  emptyLabel="—"
                />
              </div>
              <div className="flex min-w-0 flex-col gap-1.5">
                <p className="text-xs font-semibold text-muted-foreground">
                  {t("settings:audit.modal_after", "Data Sesudah Perubahan (New State)")}
                </p>
                <JsonCodeView
                  data={selected?.new_data}
                  compareWith={selected?.old_data}
                  diffTone="added"
                  emptyLabel="—"
                />
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

