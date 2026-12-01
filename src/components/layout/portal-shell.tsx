import * as React from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  ArrowRightLeftIcon,
  BellIcon,
  CheckIcon,
  ChevronDownIcon,
  FlaskConicalIcon,
  MenuIcon,
  SearchIcon,
  XIcon,
} from "lucide-react";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { LanguageToggle } from "@/components/shared/language-toggle";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { Button } from "@/components/ui/button";
import { FullScreenLoader, PageLoader } from "@/components/ui/loader";
import { GameDialogProvider } from "@/components/shared/game-dialog";
import { portalHomeForRole, useAuth } from "@/features/auth/auth-context";
import { useLanguage } from "@/lib/i18n";
import { initSupabaseRealtimeSync, useRealtimeSync } from "@/lib/realtime-cache";
import { OverlayPageScrollbar } from "./overlay-page-scrollbar";
import {
  listMyNotifications,
  markAllNotificationsRead,
} from "@/lib/operations-service";
import { getJournalLockStatus } from "@/lib/data-service";
import { cn } from "@/lib/utils";
import type { NotificationRow, UserRole } from "@/types/database.types";
import {
  NAVIGATION_SHORTCUTS_REGISTRY,
} from "@/lib/navigation-shortcuts-registry";
import { recordPageVisit } from "@/lib/navigation-history";
import { CommandPaletteDialog } from "@/components/navigation/command-palette-dialog";
import { ShortcutsSheet } from "@/components/navigation/shortcuts-sheet";
import { useGlobalShortcuts } from "@/hooks/use-global-shortcuts";
import {
  NAV_STRUCTURE_BY_ROLE,
  SIDEBAR_STORAGE_KEY,
  getNavStructureForRole,
  getRoleShortName,
  type NavEntry,
  type NavGroup,
  type NavItem,
} from "./nav-structure";
import { getHeaderBreadcrumbs } from "./breadcrumb-map";
import { ShellSidebar } from "./shell-sidebar";
import { ShellNotificationsDialog } from "./shell-notifications-dialog";

export type { NavEntry, NavGroup, NavItem };
export { NAV_STRUCTURE_BY_ROLE, getRoleShortName };

export const SidebarStateContext = React.createContext<boolean>(false);

/** Mengembalikan true apabila sidebar desktop sedang dalam kondisi tertutup/collapsed. */
export function useSidebarCollapsed(): boolean {
  return React.useContext(SidebarStateContext);
}

export function PortalShell() {
  const { profile, activeRole, availableRoles, switchRole, signOut } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const currentRole: UserRole = activeRole || profile?.role || "user";

  // State Sidebar Buka / Tutup
  const [isCollapsed, setIsCollapsed] = React.useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });

  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [notifOpen, setNotifOpen] = React.useState(false);
  const [notifications, setNotifications] = React.useState<NotificationRow[]>([]);

  // State Command Palette Modal (Pencarian Cepat)
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = React.useState(false);

  // State Panel Pintasan Keyboard (Drawer Samping Kanan)
  const [isShortcutsPanelOpen, setIsShortcutsPanelOpen] = React.useState(false);

  // Status Testing Mode / Kunci Jurnal
  const [isTestingMode, setIsTestingMode] = React.useState(false);

  React.useEffect(() => {
    let mounted = true;
    const updateTestingMode = () => {
      void getJournalLockStatus().then((isLocked) => {
        if (mounted) {
          setIsTestingMode(!isLocked);
        }
      });
    };
    const handleDataUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{ topic?: string }>).detail;
      if (!detail?.topic || detail.topic === "company_profile" || detail.topic === "all") {
        updateTestingMode();
      }
    };
    updateTestingMode();
    window.addEventListener("altcycles:journal-lock-changed", updateTestingMode);
    window.addEventListener("altcycles:data-updated", handleDataUpdated);
    return () => {
      mounted = false;
      window.removeEventListener("altcycles:journal-lock-changed", updateTestingMode);
      window.removeEventListener("altcycles:data-updated", handleDataUpdated);
    };
  }, []);

  // Hook Pintasan Keyboard Global (Pemicu '/', '?', urutan "G lalu X", dan kombinasi modifier)
  const handleOpenCommandPalette = React.useCallback(() => {
    setIsCommandPaletteOpen(true);
  }, []);

  const handleOpenShortcutsPanel = React.useCallback(() => {
    setIsCommandPaletteOpen(false);
    setIsShortcutsPanelOpen(true);
  }, []);

  useGlobalShortcuts({
    currentRole,
    onOpenCommandPalette: handleOpenCommandPalette,
    onOpenShortcutsPanel: handleOpenShortcutsPanel,
    isModalOpen: isCommandPaletteOpen || isShortcutsPanelOpen || notifOpen,
  });

  // State Dropdown Mode Aktif (Role Switcher)
  const [isRoleDropdownOpen, setIsRoleDropdownOpen] = React.useState(false);
  const [isSwitchingRole, setIsSwitchingRole] = React.useState(false);
  const roleDropdownRef = React.useRef<HTMLDivElement>(null);

  // State Popover Menu User di Sidebar Bawah & Ref Sidebar
  const [isUserMenuOpen, setIsUserMenuOpen] = React.useState(false);
  const userMenuRef = React.useRef<HTMLDivElement>(null);
  const sidebarRef = React.useRef<HTMLElement>(null);

  // State Accordion Sub-Menu Terbuka/Tertutup
  const [openGroups, setOpenGroups] = React.useState<Record<string, boolean>>(() => {
    return {
      "akuntansi": true,
      "operasional-pengeluaran": true,
      "proyek-penagihan": true,
    };
  });

  const toggleCollapsed = React.useCallback(() => {
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // Abaikan
      }
      return next;
    });
  }, []);

  const toggleGroup = React.useCallback((groupId: string) => {
    setOpenGroups((prev) => ({
      ...prev,
      [groupId]: !prev[groupId],
    }));
  }, []);

  const loadNotifications = React.useCallback(async () => {
    try {
      const rows = await listMyNotifications();
      setNotifications(rows);
    } catch {
      // Abaikan jika sesi beralih
    }
  }, []);

  React.useEffect(() => {
    // Inisialisasi Supabase Realtime Synchronization secara global
    const cleanupRealtime = initSupabaseRealtimeSync();
    return () => {
      cleanupRealtime();
    };
  }, []);

  React.useEffect(() => {
    if (profile) {
      void loadNotifications();
    }
  }, [profile, loadNotifications]);

  useRealtimeSync(
    () => {
      if (profile) void loadNotifications();
    },
    ["notifications", "payment_requests", "client_purchase_orders"],
  );

  // Handle Klik di Luar & Escape untuk Popover User Menu dan Dropdown Mode Aktif
  React.useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      if (roleDropdownRef.current && !roleDropdownRef.current.contains(target)) {
        setIsRoleDropdownOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(target)) {
        setIsUserMenuOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsRoleDropdownOpen(false);
        setIsUserMenuOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  // Otomatis tutup sidebar desktop saat kursor diklik di area mana pun selain area sidebar
  React.useEffect(() => {
    if (isCollapsed) return;

    function handleClickOutsideSidebar(event: MouseEvent) {
      const target = event.target as Node;
      if (sidebarRef.current && !sidebarRef.current.contains(target)) {
        setIsCollapsed(true);
        try {
          localStorage.setItem(SIDEBAR_STORAGE_KEY, "true");
        } catch {
          // Abaikan
        }
      }
    }

    document.addEventListener("mousedown", handleClickOutsideSidebar);
    return () => {
      document.removeEventListener("mousedown", handleClickOutsideSidebar);
    };
  }, [isCollapsed]);

  // Otomatis buka grup jika rute aktif berada di dalamnya
  React.useEffect(() => {
    if (!profile) return;
    const currentRole = activeRole || profile.role;
    const structure = NAV_STRUCTURE_BY_ROLE[currentRole] || [];
    for (const entry of structure) {
      if (entry.type === "group") {
        const hasActiveChild = entry.items.some(
          (child) => location.pathname === child.to,
        );
        if (hasActiveChild) {
          setOpenGroups((prev) => (prev[entry.id] ? prev : { ...prev, [entry.id]: true }));
        }
      }
    }
  }, [location.pathname, profile, activeRole]);

  // Otomatis catat riwayat kunjungan saat rute berubah (panggil sebelum early-return agar mematuhi React Rules of Hooks)
  React.useEffect(() => {
    if (!profile) return;
    const fullPath = location.pathname + location.search;
    const match = NAVIGATION_SHORTCUTS_REGISTRY.find(
      (item) => item.route === fullPath || item.route === location.pathname,
    );
    if (match) {
      recordPageVisit(match.id, currentRole);
    }
  }, [location.pathname, location.search, profile, currentRole]);

  if (!profile) {
    return null;
  }

  const navStructure = getNavStructureForRole(currentRole, t);
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  async function handleLogout() {
    setIsUserMenuOpen(false);
    await signOut();
    navigate("/login", { replace: true });
  }

  async function handleOpenNotifications() {
    await loadNotifications();
    setNotifOpen(true);
  }

  async function handleMarkRead() {
    await markAllNotificationsRead();
    await loadNotifications();
  }

  // Handle Pergantian Peran
  async function handleRoleSwitch(targetRole: UserRole) {
    if (targetRole === currentRole) {
      setIsRoleDropdownOpen(false);
      return;
    }
    setIsRoleDropdownOpen(false);
    setIsSwitchingRole(true);
    try {
      await switchRole(targetRole);
      navigate(portalHomeForRole(targetRole), { replace: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal beralih peran.");
    } finally {
      setTimeout(() => setIsSwitchingRole(false), 500);
    }
  }

  return (
    <GameDialogProvider>
      <div className="min-h-screen bg-background text-foreground flex flex-col md:flex-row antialiased">
      {/* Fullscreen Overlay Loader saat Ganti Peran */}
      {isSwitchingRole && (
        <FullScreenLoader
          message={t("header.switching_mode", "Mengganti Mode Operasi...")}
        />
      )}

      {/* Header Mobile dengan Safe Area Dinamis */}
      <header className="flex h-[max(3.5rem,calc(env(safe-area-inset-top)+3rem))] pt-[env(safe-area-inset-top)] items-center justify-between border-b bg-card px-4 md:hidden sticky top-0 z-40">
        <div className="flex items-center">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-9 rounded-xl text-foreground hover:bg-muted/60"
            aria-label={t("header.open_nav", "Buka menu navigasi")}
            onClick={() => setMobileOpen((prev) => !prev)}
          >
            {mobileOpen ? <XIcon className="size-5" /> : <MenuIcon className="size-5" />}
          </Button>
        </div>
        <div className="flex items-center gap-1 sm:gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-9 rounded-xl relative text-muted-foreground hover:text-foreground hover:bg-muted/60"
            aria-label={t("common:search.placeholder", "Cari halaman...")}
            onClick={() => setIsCommandPaletteOpen(true)}
          >
            <SearchIcon className="size-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-9 rounded-xl relative text-muted-foreground hover:text-foreground hover:bg-muted/60"
            aria-label={t("header.notifications", "Notifikasi")}
            onClick={() => void handleOpenNotifications()}
          >
            <BellIcon className="size-4" />
            {unreadCount > 0 && (
              <span className="absolute top-2 right-2 size-2 bg-destructive rounded-full" />
            )}
          </Button>
          <div className="flex items-center">
            <LanguageToggle size="sm" className="size-9 rounded-xl border border-transparent hover:border-border/60 bg-transparent hover:bg-muted/60 shadow-none text-muted-foreground hover:text-foreground" />
          </div>
          <div className="flex items-center">
            <ThemeToggle size="sm" className="size-9 rounded-xl border border-transparent hover:border-border/60 bg-transparent hover:bg-muted/60 shadow-none text-muted-foreground hover:text-foreground" />
          </div>
        </div>
      </header>

      {/* Overlay Backdrop Mobile */}
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs md:hidden"
          aria-hidden="true"
        />
      )}

      {/* Sidebar Dekstop & Mobile Drawer */}
      <ShellSidebar
        sidebarRef={sidebarRef}
        isCollapsed={isCollapsed}
        toggleCollapsed={toggleCollapsed}
        mobileOpen={mobileOpen}
        setMobileOpen={setMobileOpen}
        navStructure={navStructure}
        openGroups={openGroups}
        toggleGroup={toggleGroup}
        profile={profile}
        currentRole={currentRole}
        isUserMenuOpen={isUserMenuOpen}
        setIsUserMenuOpen={setIsUserMenuOpen}
        userMenuRef={userMenuRef}
        handleLogout={handleLogout}
      />

      {/* Area Konten Utama */}
      <div
        className={cn(
          "flex-1 min-w-0 flex flex-col min-h-screen transition-[margin] duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] overflow-x-clip",
          isCollapsed ? "md:ml-16" : "md:ml-64",
        )}
      >
        {/* Desktop Top Header Bar */}
        <header className="hidden md:flex h-16 border-b border-border/80 bg-card/90 backdrop-blur-md px-6 items-center justify-between sticky top-0 z-30">
          {/* Breadcrumb Navigasi Halaman */}
          <nav
            aria-label={t("common:nav.breadcrumb", "Breadcrumb")}
            className="flex items-center gap-2 text-xs text-muted-foreground min-w-0 flex-1 truncate mr-3"
          >
            {getHeaderBreadcrumbs(location.pathname, t).map((crumb, idx, arr) => {
              const isLast = idx === arr.length - 1;
              return (
                <React.Fragment key={`${crumb.label}-${idx}`}>
                  {idx > 0 ? (
                    <span className="text-muted-foreground/60 select-none">/</span>
                  ) : null}
                  {crumb.to && !isLast ? (
                    <Link
                      to={crumb.to}
                      className="hover:text-foreground transition-colors font-medium whitespace-nowrap"
                    >
                      {crumb.label}
                    </Link>
                  ) : (
                    <span className="text-foreground font-semibold truncate">
                      {crumb.label}
                    </span>
                  )}
                </React.Fragment>
              );
            })}
          </nav>

          {/* Sisi Kanan Header: Pencarian Halaman + Mode Aktif + Notifikasi + Tema */}
          <div className="flex items-center space-x-2.5 sm:space-x-3 shrink-0">
            {/* Indikator Mode Testing / Sandbox Sistem */}
            {isTestingMode && (
              <ActionTooltip content={t("header.testing_mode_tooltip", "Dalam Mode Testing")} side="bottom">
                <div
                  className="flex size-9 shrink-0 items-center justify-center rounded-2xl border border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400 shadow-2xs select-none"
                  aria-label={t("header.testing_mode_tooltip", "Dalam Mode Testing")}
                >
                  <FlaskConicalIcon className="size-4 animate-pulse text-amber-500" />
                </div>
              </ActionTooltip>
            )}

            {/* Tombol Pemicu Command Palette (Field Search Header) */}
            <div className="flex items-center">
              <ActionTooltip content={t("common:search.placeholder", "Cari halaman...")} side="bottom">
                <button
                  type="button"
                  onClick={() => setIsCommandPaletteOpen(true)}
                  className="group flex items-center justify-center sm:justify-between h-9 rounded-2xl border border-border bg-card hover:bg-muted/60 px-2.5 sm:px-3 transition-all duration-200 cursor-pointer shadow-2xs text-muted-foreground hover:text-foreground text-xs w-9 sm:w-52 lg:w-64 shrink-0"
                  aria-label={t("common:search.placeholder", "Cari halaman...")}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <SearchIcon className="size-3.5 shrink-0 text-muted-foreground group-hover:text-foreground" />
                    <span className="hidden sm:inline truncate">
                      {t("common:search.placeholder", "Cari halaman...")}
                    </span>
                  </div>
                  <kbd className="hidden sm:inline-flex items-center justify-center font-mono text-[11px] font-semibold text-muted-foreground bg-muted/80 px-1.5 py-0.5 rounded-md border border-border/80 group-hover:text-foreground">
                    /
                  </kbd>
                </button>
              </ActionTooltip>
            </div>

            {availableRoles.length >= 2 && (
              <div className="relative flex items-center" ref={roleDropdownRef}>
                <ActionTooltip content={t("header.role_switch", "Ganti peran aktif sistem")} side="bottom">
                  <button
                    type="button"
                    onClick={() => setIsRoleDropdownOpen((prev) => !prev)}
                    className="flex items-center h-9 bg-card hover:bg-muted/60 border border-border rounded-2xl px-3 transition-all duration-200 group cursor-pointer shadow-2xs shrink-0"
                  >
                    <div className="size-5.5 rounded-lg bg-primary/10 text-primary flex items-center justify-center mr-2 shrink-0">
                      <ArrowRightLeftIcon className="size-3.5" />
                    </div>
                    <div className="text-left hidden sm:flex flex-col justify-center mr-2">
                      <p className="text-[9px] font-semibold text-muted-foreground uppercase tracking-wider leading-none mb-0.5">
                        {t("header.active_mode", "Mode Aktif")}
                      </p>
                      <p className="text-xs font-bold text-foreground leading-none">
                        {getRoleShortName(currentRole, t)}
                      </p>
                    </div>
                    <ChevronDownIcon
                      className={cn(
                        "size-3.5 text-muted-foreground transition-transform duration-200 group-hover:text-foreground",
                        isRoleDropdownOpen && "rotate-180",
                      )}
                    />
                  </button>
                </ActionTooltip>

                {isRoleDropdownOpen && (
                  <div className="absolute right-0 top-full mt-2 w-56 bg-card border border-border rounded-2xl shadow-xl overflow-hidden py-1.5 animate-in fade-in zoom-in-95 duration-150 z-50">
                    <div className="px-3.5 py-1.5 border-b border-border/60 mb-1">
                      <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                        {t("header.role_switch", "Pilih Mode Peran")}
                      </p>
                    </div>
                    {availableRoles.map((role) => {
                      const isSelected = currentRole === role;
                      return (
                        <button
                          key={role}
                          type="button"
                          onClick={() => void handleRoleSwitch(role)}
                          className={cn(
                            "w-full px-3.5 py-2.5 text-left text-xs font-medium flex items-center justify-between transition-colors cursor-pointer",
                            isSelected
                              ? "bg-primary/10 text-primary font-bold"
                              : "text-foreground hover:bg-muted/60",
                          )}
                        >
                          <span className="capitalize">
                            {getRoleShortName(role, t)}
                          </span>
                          {isSelected && <CheckIcon className="size-3.5 text-primary" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Tombol Lonceng Notifikasi */}
            <ActionTooltip content={t("header.notifications", "Notifikasi sistem")} side="bottom">
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => void handleOpenNotifications()}
                className="relative size-9 rounded-2xl border-border bg-card hover:bg-muted/60 shadow-2xs cursor-pointer"
                aria-label={t("common:header.notifications", "Notifikasi sistem")}
              >
                <BellIcon className="size-4 text-muted-foreground" />
                {unreadCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 size-2 bg-destructive rounded-full" />
                )}
              </Button>
            </ActionTooltip>

            {/* Tombol Pengalih Bahasa (Dual/Multi Bahasa) */}
            <div className="flex items-center">
              <LanguageToggle size="sm" className="size-9 rounded-2xl border border-border shadow-2xs" />
            </div>

            {/* Tombol Mode Tema */}
            <div className="flex items-center">
              <ActionTooltip content={t("header.theme", "Ganti mode tema")} side="bottom">
                <ThemeToggle size="sm" className="size-9 rounded-2xl border border-border shadow-2xs" />
              </ActionTooltip>
            </div>
          </div>
        </header>

        {/* Konten Halaman */}
        <main className="flex-1 flex flex-col min-w-0 bg-background max-sm:px-[clamp(1rem,6.36vw,1.5625rem)] px-4 sm:px-6 lg:px-8 pt-4 pb-[max(2rem,calc(env(safe-area-inset-bottom)+1.5rem))] overflow-x-clip">
          <div className="w-full max-w-[1400px] min-w-0 flex-1 flex flex-col gap-5">
            <SidebarStateContext.Provider value={isCollapsed}>
              <React.Suspense fallback={<PageLoader />}>
                <Outlet />
              </React.Suspense>
            </SidebarStateContext.Provider>
          </div>
        </main>
      </div>

      {/* Floating Scrollbar */}
      <OverlayPageScrollbar />

      {/* Dialog Notifikasi */}
      <ShellNotificationsDialog
        open={notifOpen}
        onOpenChange={setNotifOpen}
        notifications={notifications}
        unreadCount={unreadCount}
        onMarkAllRead={handleMarkRead}
        onNavigate={(path) => navigate(path)}
      />

      {/* Dialog Command Palette (Pencarian Halaman & Aksi Cepat) */}
      <CommandPaletteDialog
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onOpenShortcutsPanel={() => {
          setIsCommandPaletteOpen(false);
          setIsShortcutsPanelOpen(true);
        }}
        currentRole={currentRole}
      />

      {/* Panel Pintasan Keyboard (Drawer Samping Kanan Penuh Tinggi) */}
      <ShortcutsSheet
        isOpen={isShortcutsPanelOpen}
        onClose={() => setIsShortcutsPanelOpen(false)}
        currentRole={currentRole}
      />
    </div>
    </GameDialogProvider>
  );
}
