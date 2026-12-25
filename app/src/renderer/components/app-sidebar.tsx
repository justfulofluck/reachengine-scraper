import {
  ClipboardList,
  LayoutDashboard,
  Layers,
  LogOut,
  Mail,
  Map as MapIcon,
  Settings,
} from "lucide-react";
import logoMark from "@/assets/reachengine_mark.png";
import type { View } from "@/lib/navigation";
import { cn } from "@/lib/utils";

const NAV_ITEMS: { view: View; label: string; icon: typeof MapIcon }[] = [
  { view: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { view: "map", label: "New Scrape", icon: MapIcon },
  { view: "campaigns", label: "Campaigns", icon: Layers },
  { view: "mailer", label: "Lead Distribution", icon: Mail },
  { view: "jobs", label: "Jobs", icon: ClipboardList },
  { view: "settings", label: "Settings", icon: Settings },
];

interface AppSidebarProps {
  active: View;
  onNavigate: (view: View) => void;
  onLogout?: () => void;
  collapsed?: boolean;
}

export function AppSidebar({ active, onNavigate, onLogout, collapsed = false }: AppSidebarProps) {
  return (
    <aside
      className={cn(
        "flex h-full shrink-0 flex-col overflow-hidden border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[width]",
        collapsed ? "w-14" : "w-52 max-lg:w-14"
      )}
    >
      {/* Logo / brand */}
      <div
        className={cn(
          "mac-drag-region flex items-center py-4 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
          collapsed ? "justify-center gap-0 px-0" : "gap-2.5 px-3 max-lg:justify-center max-lg:gap-0 max-lg:px-0"
        )}
      >
        <img
          src={logoMark}
          alt="ReachEngine"
          className="h-7 w-7 shrink-0 select-none object-contain"
        />
        <div
          className={cn(
            "flex min-w-0 flex-col leading-tight transition-all duration-200 ease-out",
            collapsed
              ? "w-0 overflow-hidden opacity-0"
              : "opacity-100 max-lg:w-0 max-lg:overflow-hidden max-lg:opacity-0"
          )}
        >
          <span className="truncate text-sm font-bold tracking-tight text-white">
            Reach<span className="font-semibold text-[#CBD5E1]">Engine</span>
          </span>
          <span className="truncate text-[11px] text-muted-foreground">Desktop Scraper</span>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-px overflow-y-auto border-t border-sidebar-border px-2 py-3">
        {NAV_ITEMS.map(({ view, label, icon: Icon }) => (
          <button
            key={view}
            onClick={() => onNavigate(view)}
            aria-current={active === view ? "page" : undefined}
            title={label}
            className={cn(
              // macOS sidebars tint the selected row's glyph and label with the
              // accent; the fill stays neutral so the tint carries the state.
              "flex h-9 w-full cursor-pointer items-center rounded-[var(--radius-control)] text-sm font-medium transition-all duration-200 ease-out",
              collapsed ? "justify-center gap-0 px-0" : "gap-2.5 px-2.5 max-lg:justify-center max-lg:gap-0 max-lg:px-0",
              active === view
                ? "bg-[var(--color-fill-3)] text-[var(--text-accent)]"
                : "text-sidebar-foreground hover:bg-[var(--color-fill-1)]"
            )}
          >
            <Icon className="h-[18px] w-[18px] shrink-0" />
            <span
              className={cn(
                "truncate transition-all duration-200 ease-out",
                collapsed
                  ? "w-0 overflow-hidden opacity-0"
                  : "opacity-100 max-lg:w-0 max-lg:overflow-hidden max-lg:opacity-0"
              )}
            >
              {label}
            </span>
          </button>
        ))}
      </nav>

      {/* Footer */}
      {onLogout && (
        <div className="border-t border-sidebar-border px-2 pb-3 pt-2">
          <button
            type="button"
            onClick={onLogout}
            title="Logout"
            className={cn(
              "flex h-8 w-full cursor-pointer items-center rounded-[var(--radius-control)] text-xs text-muted-foreground transition-all duration-200 ease-out hover:bg-[var(--color-fill-1)] hover:text-foreground",
              collapsed ? "justify-center gap-0 px-0" : "gap-2 px-2 max-lg:justify-center max-lg:gap-0 max-lg:px-0"
            )}
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" />
            <span
              className={cn(
                "truncate transition-all duration-200 ease-out",
                collapsed
                  ? "w-0 overflow-hidden opacity-0"
                  : "opacity-100 max-lg:w-0 max-lg:overflow-hidden max-lg:opacity-0"
              )}
            >
              Logout
            </span>
          </button>
        </div>
      )}
    </aside>
  );
}
