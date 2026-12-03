import * as React from "react";
import { Link } from "react-router-dom";
import { TrendingDownIcon, TrendingUpIcon } from "lucide-react";
import { AnimatedNumber } from "@/components/shared/animated-number";
import { TruncatedTooltipText } from "@/components/shared/page-header";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export interface DashboardKpiCardProps {
  label: string;
  value?: number;
  displayValue?: React.ReactNode;
  valueClassName?: string;
  formatter?: (val: number) => string;
  suffix?: string;
  subtext?: React.ReactNode;
  icon: React.ComponentType<{ className?: string }>;
  iconTone?: string;
  to?: string;
  sparklineData?: number[];
  changePercent?: number | null;
  changeLabel?: string;
  invertChangeTone?: boolean;
  className?: string;
  compactMobile?: boolean;
}

/** Menghasilkan kelas hover border & background semantik yang selaras dengan warna iconTone KPI */
export function getKpiHoverClass(iconTone: string = ""): string {
  if (iconTone.includes("amber") || iconTone.includes("yellow") || iconTone.includes("orange")) {
    return "hover:border-amber-500/60 hover:bg-amber-500/[0.04] dark:hover:border-amber-500/50 dark:hover:bg-amber-500/[0.06]";
  }
  if (iconTone.includes("violet") || iconTone.includes("purple")) {
    return "hover:border-violet-500/60 hover:bg-violet-500/[0.04] dark:hover:border-violet-500/50 dark:hover:bg-violet-500/[0.06]";
  }
  if (iconTone.includes("emerald") || iconTone.includes("green")) {
    return "hover:border-emerald-500/60 hover:bg-emerald-500/[0.04] dark:hover:border-emerald-500/50 dark:hover:bg-emerald-500/[0.06]";
  }
  if (iconTone.includes("rose") || iconTone.includes("red")) {
    return "hover:border-rose-500/60 hover:bg-rose-500/[0.04] dark:hover:border-rose-500/50 dark:hover:bg-rose-500/[0.06]";
  }
  if (iconTone.includes("sky") || iconTone.includes("cyan")) {
    return "hover:border-sky-500/60 hover:bg-sky-500/[0.04] dark:hover:border-sky-500/50 dark:hover:bg-sky-500/[0.06]";
  }
  // Default primary blue
  return "hover:border-primary/60 hover:bg-primary/[0.04] dark:hover:border-primary/50 dark:hover:bg-primary/[0.06]";
}

/** Mini Sparkline SVG rendering without external dependencies */
function MiniSparkline({
  data,
  color = "var(--status-success-fg, #10b981)",
}: {
  data: number[];
  color?: string;
}) {
  const uid = React.useId().replace(/:/g, "");
  if (!data || data.length < 2) {
    return null;
  }

  const width = 58;
  const height = 22;
  const pad = 2;

  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;

  const points = data.map((val, idx) => {
    const x = pad + (idx / (data.length - 1)) * (width - pad * 2);
    const y = height - pad - ((val - min) / range) * (height - pad * 2);
    return { x, y };
  });

  const pathD = points.reduce((acc, pt, i) => {
    return i === 0 ? `M ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}` : `${acc} L ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
  }, "");

  const fillD = `${pathD} L ${points[points.length - 1]?.x.toFixed(1)} ${height} L ${points[0]?.x.toFixed(1)} ${height} Z`;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="overflow-visible shrink-0 select-none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`spark-grad-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.3" />
          <stop offset="100%" stopColor={color} stopOpacity="0.0" />
        </linearGradient>
      </defs>
      <path d={fillD} fill={`url(#spark-grad-${uid})`} />
      <path
        d={pathD}
        fill="none"
        stroke={color}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function KpiCard({
  label,
  value,
  displayValue,
  valueClassName,
  formatter,
  suffix,
  subtext,
  icon: Icon,
  iconTone = "bg-primary/10 text-primary dark:text-cyan-400 border-primary/20",
  to,
  sparklineData,
  changePercent,
  changeLabel,
  invertChangeTone = false,
  className,
  compactMobile = false,
}: DashboardKpiCardProps) {
  const hasChange = changePercent !== null && changePercent !== undefined && !Number.isNaN(changePercent);
  const isPositive = (changePercent ?? 0) >= 0;

  // Semantic color logic
  let trendColorClass = "text-muted-foreground";
  if (hasChange) {
    if (changePercent === 0) {
      trendColorClass = "text-muted-foreground";
    } else if (invertChangeTone) {
      trendColorClass = isPositive
        ? "text-rose-600 dark:text-rose-400"
        : "text-emerald-600 dark:text-emerald-400";
    } else {
      trendColorClass = isPositive
        ? "text-emerald-600 dark:text-emerald-400"
        : "text-rose-600 dark:text-rose-400";
    }
  }

  const sparklineColor = hasChange
    ? trendColorClass.includes("emerald")
      ? "var(--status-success-fg, #10b981)"
      : trendColorClass.includes("rose")
        ? "var(--status-danger-fg, #f43f5e)"
        : "var(--primary, #0B43C8)"
    : "var(--primary, #0B43C8)";

  const hoverToneClass = getKpiHoverClass(iconTone);

  const content = (
    <Card
      data-slot="kpi-card"
      className={cn(
        "rounded-2xl border-border/80 bg-card p-4 xl:p-5 shadow-2xs flex flex-col justify-between gap-2.5 sm:gap-3 h-full transition-all duration-200 group cursor-pointer",
        compactMobile
          ? "max-sm:px-3.5 max-sm:py-2.5 max-sm:gap-1.5"
          : "max-sm:p-3 max-sm:gap-2.5",
        hoverToneClass,
        className,
      )}
    >
      <div className="flex items-center justify-between max-sm:gap-2 gap-2.5 xl:gap-3">
        <div className="min-w-0 flex-1">
          <TruncatedTooltipText
            as="p"
            className="max-sm:text-[11px] text-xs font-medium text-muted-foreground leading-tight"
          >
            {label}
          </TruncatedTooltipText>
          <div
            className={cn(
              "text-lg sm:text-xl 2xl:text-2xl font-bold tracking-tight text-foreground tabular-nums truncate leading-tight",
              compactMobile
                ? "max-sm:text-[17px] max-sm:leading-tight max-sm:mt-0 max-sm:py-0"
                : "max-sm:text-base max-sm:mt-0.5 mt-1 py-0.5",
              valueClassName,
            )}
          >
            {displayValue ? (
              displayValue
            ) : (
              <AnimatedNumber value={value ?? 0} formatter={formatter} suffix={suffix} />
            )}
          </div>
        </div>
        <div
          className={cn(
            "flex size-10 xl:size-11 shrink-0 items-center justify-center rounded-xl border transition-transform duration-150",
            compactMobile
              ? "max-sm:size-8 max-sm:rounded-lg"
              : "max-sm:size-9",
            to && "group-hover:scale-105",
            iconTone,
          )}
        >
          <Icon
            className={cn(
              "size-6 sm:size-6.5",
              compactMobile ? "max-sm:size-4" : "max-sm:size-4.5",
            )}
          />
        </div>
      </div>

      <div
        className={cn(
          "flex items-center justify-between gap-2 pt-1 border-t border-border/50 min-h-[26px]",
          compactMobile
            ? "max-sm:min-h-0 max-sm:pt-1 max-sm:border-border/40"
            : "max-sm:min-h-[22px]",
        )}
      >
        <div className="min-w-0 flex-1 flex items-center gap-1.5 overflow-hidden max-sm:text-[10px] text-[11px] leading-tight">
          {hasChange ? (
            <span
              className={cn(
                "inline-flex items-center gap-0.5 font-semibold tabular-nums shrink-0",
                trendColorClass,
              )}
            >
              {isPositive ? (
                <TrendingUpIcon className="size-3 shrink-0" />
              ) : (
                <TrendingDownIcon className="size-3 shrink-0" />
              )}
              {isPositive ? `+${changePercent.toFixed(1)}%` : `${changePercent.toFixed(1)}%`}
            </span>
          ) : null}
          {changeLabel ? (
            <TruncatedTooltipText
              as="span"
              wrapperClassName="min-w-0 flex-1 truncate"
              className="text-muted-foreground truncate"
            >
              {changeLabel}
            </TruncatedTooltipText>
          ) : subtext ? (
            <TruncatedTooltipText
              as="span"
              wrapperClassName="min-w-0 flex-1 truncate"
              className="text-muted-foreground truncate"
            >
              {subtext}
            </TruncatedTooltipText>
          ) : null}
        </div>

        {sparklineData && sparklineData.length >= 2 ? (
          <div className="max-sm:hidden shrink-0 pl-1.5">
            <MiniSparkline data={sparklineData} color={sparklineColor} />
          </div>
        ) : (
          <div className="max-sm:hidden w-[58px] h-[22px] shrink-0" aria-hidden="true" />
        )}
      </div>
    </Card>
  );

  if (to) {
    return (
      <Link to={to} className="block h-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-2xl">
        {content}
      </Link>
    );
  }

  return content;
}
