import { ExportDownloadMenu } from "@/components/shared/export-download-menu";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CardHeaderWithInfo } from "@/components/shared/card-header-with-info";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useLanguage } from "@/lib/i18n";
import { getLocalizedAccountName } from "@/lib/glossary";
import { cn } from "@/lib/utils";
import { formatSplitzCurrency } from "./reports-common";

export interface TrialBalanceData {
  rows: Array<{
    accountId: string;
    code: string;
    name: string;
    endingDebit: number;
    endingCredit: number;
  }>;
  sumEndingDebit: number;
  sumEndingCredit: number;
}

interface TrialBalanceViewProps {
  trialBalance: TrialBalanceData;
  balanceType: "adjusted" | "unadjusted";
  setBalanceType: (type: "adjusted" | "unadjusted") => void;
  isBalanced: boolean;
  balanceDifference: number;
  onExportExcel: () => void | Promise<void>;
  onExportPdf: () => void | Promise<void>;
  onExportCsv: () => void | Promise<void>;
}

export function TrialBalanceView({
  trialBalance,
  balanceType,
  setBalanceType,
  onExportExcel,
  onExportPdf,
  onExportCsv,
}: TrialBalanceViewProps) {
  const { t, language } = useLanguage();

  return (
    <div className="flex flex-col gap-6">
      <Card className="rounded-2xl border-border/80 bg-card overflow-hidden shadow-2xs">
        <CardHeaderWithInfo
          title={t("accounting:reports.tab_trial_balance", "Neraca Saldo")}
          description={t(
            "accounting:tabs.neraca_saldo_desc",
            "Verifikasi keseimbangan total debit vs kredit (balancing check)",
          )}
          controls={
            <div className="flex items-center gap-2">
              {/* Selector Sebelum Penyesuaian vs Setelah Penyesuaian */}
              <div className="flex bg-muted/40 p-1 rounded-xl border border-border/70 shadow-xs text-xs font-semibold gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setBalanceType("unadjusted")}
                  className={cn(
                    "h-7 px-3 rounded-lg transition-all text-xs",
                    balanceType === "unadjusted"
                      ? "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground shadow-xs font-bold"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {language === "en"
                    ? "Sebelum Penyesuaian"
                    : "Sebelum Penyesuaian"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setBalanceType("adjusted")}
                  className={cn(
                    "h-7 px-3 rounded-lg transition-all text-xs",
                    balanceType === "adjusted"
                      ? "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground shadow-xs font-bold"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {language === "en"
                    ? "Setelah Penyesuaian"
                    : "Setelah Penyesuaian"}
                </Button>
              </div>

              <ExportDownloadMenu
                label={t("common:action.export_download", "Unduh / Ekspor")}
                onExportExcel={onExportExcel}
                onExportPdf={onExportPdf}
                onExportCsv={onExportCsv}
                size="icon"
              />
            </div>
          }
        />

        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40 border-b border-border/80">
              <TableHead className="px-6 py-4 font-semibold whitespace-nowrap text-center w-36">
                {t("accounting:coa.col_code", "No. Akun")}
              </TableHead>
              <TableHead className="px-6 py-4 font-semibold whitespace-nowrap text-center">
                {t("accounting:coa.col_name", "Nama Akun")}
              </TableHead>
              <TableHead className="px-6 py-4 font-semibold text-center w-60 sm:w-72">
                {t("accounting:journals.col_debit", "Debit")}
              </TableHead>
              <TableHead className="px-6 py-4 font-semibold text-center w-60 sm:w-72">
                {language === "en" ? "Credit" : "Kredit"}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="divide-y divide-border/60 text-foreground">
            {trialBalance.rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="px-6 py-12 text-center text-muted-foreground">
                  {language === "en"
                    ? "No trial balance data in the selected period."
                    : "Belum ada data neraca saldo pada periode terpilih."}
                </TableCell>
              </TableRow>
            ) : (
              trialBalance.rows.map((item) => (
                <TableRow key={item.accountId} className="hover:bg-muted/30 transition-colors">
                  <TableCell className="px-6 py-3.5 font-mono font-medium text-xs text-center text-foreground">
                    {item.code}
                  </TableCell>
                  <TableCell className="px-6 py-3.5 text-xs text-foreground font-medium">
                    {getLocalizedAccountName(item, language)}
                  </TableCell>
                  <TableCell className="px-6 py-3.5 text-right text-xs tabular-nums">
                    {formatSplitzCurrency(item.endingDebit)}
                  </TableCell>
                  <TableCell className="px-6 py-3.5 text-right text-xs tabular-nums">
                    {formatSplitzCurrency(item.endingCredit)}
                  </TableCell>
                </TableRow>
              ))
            )}
            <TableRow className="bg-muted/30 hover:bg-muted/30 border-t-2 border-border/80 font-bold">
              <TableCell colSpan={2} className="px-6 py-4 text-right font-bold text-sm text-foreground">
                {language === "en" ? "Grand Total:" : "Total Keseluruhan:"}
              </TableCell>
              <TableCell className="px-6 py-4 text-right font-bold text-sm text-foreground tabular-nums">
                {formatSplitzCurrency(trialBalance.sumEndingDebit)}
              </TableCell>
              <TableCell className="px-6 py-4 text-right font-bold text-sm text-foreground tabular-nums">
                {formatSplitzCurrency(trialBalance.sumEndingCredit)}
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
