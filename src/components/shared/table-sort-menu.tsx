import * as React from "react";
import { createPortal } from "react-dom";
import { ArrowUpDownIcon, CheckIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import {
  TOOLBAR_BUTTON_CLASS,
  TOOLBAR_ACTIVE_EXPANDED_CLASS,
} from "@/components/shared/toolbar-button";
import { useLanguage } from "@/lib/i18n";

export interface SortFieldOption<T extends string = string> {
  value?: T;
  key?: T;
  label: string;
}

export interface TableSortMenuProps<T extends string = string> {
  sortKey?: T;
  selectedKey?: T;
  sortOrder?: "asc" | "desc";
  sortDirection?: "asc" | "desc";
  options: SortFieldOption<T>[];
  onSortChange: (key: T, order: "asc" | "desc") => void;
  defaultSortKey?: T;
  defaultKey?: T;
  defaultSortOrder?: "asc" | "desc";
  defaultDirection?: "asc" | "desc";
  ascLabel?: string;
  descLabel?: string;
  className?: string;
  buttonLabel?: string;
}

export function TableSortMenu<T extends string = string>({
  sortKey,
  selectedKey,
  sortOrder,
  sortDirection,
  options,
  onSortChange,
  defaultSortKey,
  defaultKey,
  defaultSortOrder,
  defaultDirection,
  ascLabel,
  descLabel,
  className,
  buttonLabel,
}: TableSortMenuProps<T>) {
  const { t } = useLanguage();
  const [isOpen, setIsOpen] = React.useState(false);
  const [coords, setCoords] = React.useState<{ top: number; left: number; isUpward: boolean } | null>(null);
  const triggerRef = React.useRef<HTMLButtonElement | null>(null);
  const menuRef = React.useRef<HTMLDivElement | null>(null);

  const getOptValue = (opt?: SortFieldOption<T>): T => (opt ? (opt.value ?? opt.key) : "") as T;

  const activeKey = (sortKey ?? selectedKey ?? getOptValue(options[0])) as T;
  const activeOrder = (sortOrder ?? sortDirection ?? "asc") as "asc" | "desc";
  const effectiveDefaultKey = (defaultSortKey ?? defaultKey ?? getOptValue(options[0])) as T;
  const effectiveDefaultOrder = (defaultSortOrder ?? defaultDirection ?? "asc") as "asc" | "desc";

  const isDefault =
    activeKey === effectiveDefaultKey && activeOrder === effectiveDefaultOrder;

  const currentOption = options.find((opt) => getOptValue(opt) === activeKey) ?? options[0];

  const resolvedAscLabel =
    ascLabel || t("common:sort.ascending", "Ascending (A-Z)");
  const resolvedDescLabel =
    descLabel || t("common:sort.descending", "Descending (Z-A)");

  const updatePosition = React.useCallback(() => {
    if (!triggerRef.current) return null;
    const rect = triggerRef.current.getBoundingClientRect();
    const menuWidth = 200;
    const menuHeight = 220;
    const padding = 12;

    let left = rect.right - menuWidth;
    if (left < padding) left = padding;
    if (left + menuWidth > window.innerWidth - padding) {
      left = window.innerWidth - menuWidth - padding;
    }

    const spaceBelow = window.innerHeight - rect.bottom;
    const isUpward = spaceBelow < menuHeight && rect.top > menuHeight;
    const top = isUpward ? rect.top - menuHeight - 6 : rect.bottom + 6;

    const newCoords = {
      top: Math.round(top),
      left: Math.round(left),
      isUpward,
    };
    setCoords(newCoords);
    return newCoords;
  }, []);

  const handleToggle = React.useCallback(() => {
    if (!isOpen) {
      updatePosition();
      setIsOpen(true);
    } else {
      setIsOpen(false);
    }
  }, [isOpen, updatePosition]);

  React.useEffect(() => {
    if (!isOpen) return;

    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node | null;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setIsOpen(false);
    }

    function handleScrollOrResize() {
      updatePosition();
    }

    document.addEventListener("pointerdown", handleClickOutside);
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);

    return () => {
      document.removeEventListener("pointerdown", handleClickOutside);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [isOpen, updatePosition]);

  const activeDisplayLabel =
    buttonLabel ||
    (activeOrder === "desc"
      ? `${currentOption?.label ?? ""} (${t("common:sort.short_desc", "Descending")})`
      : `${currentOption?.label ?? ""} (${t("common:sort.short_asc", "Ascending")})`);

  const trigger = isDefault ? (
    <ActionTooltip content={t("common:action.sort", "Urutan data")}>
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggle}
        aria-label={t("common:action.sort", "Urutan data")}
        aria-expanded={isOpen}
        className={cn(
          TOOLBAR_BUTTON_CLASS,
          isOpen && "ring-2 ring-primary/30",
          className,
        )}
      >
        <ArrowUpDownIcon className="size-4 text-primary-foreground shrink-0" />
        <span className="sr-only">{t("common:action.sort", "Urutan data")}</span>
      </button>
    </ActionTooltip>
  ) : (
    <button
      ref={triggerRef}
      type="button"
      onClick={handleToggle}
      aria-expanded={isOpen}
      className={cn(
        TOOLBAR_ACTIVE_EXPANDED_CLASS,
        isOpen && "ring-2 ring-primary/30",
        className,
      )}
    >
      <ArrowUpDownIcon className="size-3.5 text-primary-foreground shrink-0" />
      <span className="truncate">{activeDisplayLabel}</span>
    </button>
  );

  return (
    <>
      {trigger}
      {isOpen &&
        coords &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            style={{ top: coords.top, left: coords.left, width: 200 }}
            role="menu"
            aria-orientation="vertical"
            className={cn(
              "fixed z-[99999] w-[200px] min-w-[200px] rounded-xl border border-border/80 bg-popover text-popover-foreground p-1 shadow-xl duration-150 animate-in fade-in-0 zoom-in-95 ease-out select-none motion-reduce:animate-none",
              coords.isUpward ? "origin-bottom-right" : "origin-top-right",
            )}
          >
            {/* Opsi Kriteria / Kolom Urutan */}
            <div className="px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
              {t("common:sort.field_title", "Kriteria Urutan")}
            </div>
            <div className="space-y-0.5">
              {options.map((opt) => {
                const optVal = getOptValue(opt);
                const isSelected = optVal === activeKey;
                return (
                  <button
                    key={optVal}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isSelected}
                    onClick={() => {
                      onSortChange(optVal, activeOrder);
                      setIsOpen(false);
                    }}
                    className={cn(
                      "relative flex w-full min-w-0 cursor-pointer select-none items-center rounded-lg py-1.5 pl-2.5 pr-8 text-xs sm:text-sm leading-snug outline-none transition-colors text-left",
                      isSelected
                        ? "bg-accent text-accent-foreground font-semibold"
                        : "text-foreground hover:bg-muted/70",
                    )}
                  >
                    <span className="truncate">{opt.label}</span>
                    {isSelected && (
                      <span className="absolute right-2 flex size-3.5 items-center justify-center text-primary">
                        <CheckIcon className="size-4" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="h-px bg-border/70 my-1" />

            {/* Opsi Arah Urutan: Ascending / Descending */}
            <div className="px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
              {t("common:sort.order_title", "Arah Urutan")}
            </div>
            <div className="space-y-0.5">
              <button
                type="button"
                role="menuitemradio"
                aria-checked={activeOrder === "asc"}
                onClick={() => {
                  onSortChange(activeKey, "asc");
                  setIsOpen(false);
                }}
                className={cn(
                  "relative flex w-full min-w-0 cursor-pointer select-none items-center rounded-lg py-1.5 pl-2.5 pr-8 text-xs sm:text-sm leading-snug outline-none transition-colors text-left",
                  activeOrder === "asc"
                    ? "bg-accent text-accent-foreground font-semibold"
                    : "text-foreground hover:bg-muted/70",
                )}
              >
                <span className="truncate">{resolvedAscLabel}</span>
                {activeOrder === "asc" && (
                  <span className="absolute right-2 flex size-3.5 items-center justify-center text-primary">
                    <CheckIcon className="size-4" />
                  </span>
                )}
              </button>

              <button
                type="button"
                role="menuitemradio"
                aria-checked={activeOrder === "desc"}
                onClick={() => {
                  onSortChange(activeKey, "desc");
                  setIsOpen(false);
                }}
                className={cn(
                  "relative flex w-full min-w-0 cursor-pointer select-none items-center rounded-lg py-1.5 pl-2.5 pr-8 text-xs sm:text-sm leading-snug outline-none transition-colors text-left",
                  activeOrder === "desc"
                    ? "bg-accent text-accent-foreground font-semibold"
                    : "text-foreground hover:bg-muted/70",
                )}
              >
                <span className="truncate">{resolvedDescLabel}</span>
                {activeOrder === "desc" && (
                  <span className="absolute right-2 flex size-3.5 items-center justify-center text-primary">
                    <CheckIcon className="size-4" />
                  </span>
                )}
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
