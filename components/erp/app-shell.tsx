"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import {
  Bell, BriefcaseBusiness, CalendarDays, ChartNoAxesCombined, Check, ChevronDown, CircleHelp, FileChartColumn,
  Gauge, LogOut, Menu, Moon, PackageCheck, Search, Settings, SlidersHorizontal,
  Sparkles, Sun, UserCog, UsersRound, WalletCards, Warehouse as WarehouseIcon, X,
} from "lucide-react";
import { Brand } from "@/components/brand";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { canManageAccessUsers, hasPermission, type Permission } from "@/lib/auth/permissions";
import type { AppUser } from "@/lib/auth/session";
import { useTheme } from "@/components/theme-provider";

type NavItem = { label: string; href: string; icon: LucideIcon; permission: Permission };

const sections: { label: string; items: NavItem[] }[] = [
  { label: "Workspace", items: [
    { label: "Dashboard", href: "/dashboard", icon: Gauge, permission: "dashboard.view" },
    { label: "People & HR", href: "/hr", icon: UsersRound, permission: "hr.view" },
    { label: "Leave", href: "/leave", icon: CalendarDays, permission: "dashboard.view" },
    { label: "Finance", href: "/finance", icon: WalletCards, permission: "finance.view" },
    { label: "Sales", href: "/sales", icon: BriefcaseBusiness, permission: "sales.view" },
    { label: "Calendar", href: "/sales/calendar", icon: CalendarDays, permission: "calendar.view" },
    { label: "Performance", href: "/sales/performance", icon: ChartNoAxesCombined, permission: "performance.view" },
    { label: "Warehouse", href: "/warehouse", icon: WarehouseIcon, permission: "shipping.view" },
    { label: "Shipping", href: "/shipping", icon: PackageCheck, permission: "shipping.view" },
  ]},
  { label: "Intelligence", items: [
    { label: "Reports", href: "/reports", icon: FileChartColumn, permission: "reports.view" },
  ]},
  { label: "Workspace admin", items: [
    { label: "Settings", href: "/settings", icon: Settings, permission: "settings.view" },
    { label: "Access Control", href: "/settings/access", icon: UserCog, permission: "admin.manage" },
  ]},
];

export function AppShell({ user, children }: { user: AppUser; children: React.ReactNode }) {
  const pathname = usePathname();
  const { theme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  function signOut() {
    window.location.assign("/api/auth/demo/logout");
  }

  const sidebar = (
    <div className="flex h-full flex-col bg-[#0a302e] text-white dark:bg-[#081f1f]">
      <div className="flex h-[76px] items-center justify-between border-b border-white/[.08] px-5">
        <Brand inverse />
        <button className="rounded-lg p-1 text-white/60 hover:bg-white/10 hover:text-white lg:hidden" onClick={() => setMobileOpen(false)} aria-label="Close navigation"><X /></button>
      </div>
      <nav className="scrollbar-thin flex-1 overflow-y-auto px-3 py-5" aria-label="Primary navigation">
        {sections.map((section) => {
          const visible = section.items.filter((item) => hasPermission(user.permissions, item.permission) && (item.href !== "/settings/access" || canManageAccessUsers(user)));
          if (!visible.length) return null;
          return (
            <div className="mb-6" key={section.label}>
              <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[.18em] text-white/35">{section.label}</p>
              <div className="space-y-1">
                {visible.map((item) => {
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <Link key={item.href} href={item.href} onClick={() => setMobileOpen(false)} className={cn(
                      "group flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-all",
                      active ? "bg-white text-[#0c3432] shadow-sm" : "text-white/65 hover:bg-white/[.07] hover:text-white",
                    )}>
                      <item.icon className={cn("size-[18px]", active ? "text-[#0b766f]" : "text-white/45 group-hover:text-white/80")} />
                      <span className="flex-1">{item.label}</span>
                      {active && <span className="size-1.5 rounded-full bg-[#0b766f]" />}
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>
      <div className="m-3 rounded-xl border border-white/[.08] bg-white/[.05] p-3">
        <div className="flex items-center gap-2 text-xs font-semibold"><Sparkles className="size-3.5 text-teal-300" />Foundation online</div>
        <p className="mt-2 text-[11px] leading-relaxed text-white/50">Unified identity, permissions, and people operations are online.</p>
      </div>
      <div className="border-t border-white/[.08] px-4 py-3">
        <div className="flex items-center gap-3">
          <Avatar name={user.fullName} />
          <span className="min-w-0"><span className="block truncate text-xs font-semibold">{user.fullName}</span><span className="mt-1 block truncate text-[10px] text-white/45">{user.jobTitle}</span></span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[248px] lg:block">{sidebar}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button className="absolute inset-0 bg-black/55 backdrop-blur-sm" onClick={() => setMobileOpen(false)} aria-label="Close navigation overlay" />
          <aside className="relative h-full w-[280px] shadow-2xl">{sidebar}</aside>
        </div>
      )}

      <div className="lg:pl-[248px]">
        <header className="sticky top-0 z-30 flex h-[76px] items-center gap-3 border-b bg-card/90 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open navigation"><Menu /></Button>
          <div className="relative hidden w-full max-w-xl sm:block">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input className="h-10 w-full rounded-xl border border-transparent bg-muted/70 pl-10 pr-16 text-sm outline-none transition placeholder:text-muted-foreground focus:border-primary/20 focus:ring-2 focus:ring-primary/15" placeholder="Search workspace…" aria-label="Search workspace" />
            <kbd className="absolute right-3 top-1/2 -translate-y-1/2 rounded border bg-card px-1.5 py-0.5 text-[10px] text-muted-foreground">⌘ K</kbd>
          </div>

          <div className="ml-auto flex items-center gap-1.5">
            <Button variant="ghost" size="icon" className="text-muted-foreground" onClick={toggleTheme} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}>
              {theme === "dark" ? <Sun /> : <Moon />}
            </Button>
            <Button variant="ghost" size="icon" className="hidden text-muted-foreground sm:inline-flex" aria-label="Help"><CircleHelp /></Button>
            <Button variant="ghost" size="icon" className="relative text-muted-foreground" aria-label="Notifications"><Bell /><span className="absolute right-2.5 top-2 size-2 rounded-full bg-orange-500 ring-2 ring-card" /></Button>
            <div className="mx-1 hidden h-6 w-px bg-border sm:block" />
            <div className="relative">
              {profileOpen && <button className="fixed inset-0 z-40 cursor-default" onClick={() => setProfileOpen(false)} aria-label="Close profile menu" />}
              <button onClick={() => setProfileOpen((value) => !value)} className="relative z-50 flex items-center gap-2 rounded-xl p-1.5 transition hover:bg-muted" aria-expanded={profileOpen} aria-haspopup="menu">
                <Avatar name={user.fullName} className="size-8" />
                <span className="hidden max-w-32 text-left md:block"><span className="block truncate text-xs font-semibold">{user.fullName}</span><span className="mt-0.5 block truncate text-[10px] text-muted-foreground">{user.roles[0]?.replaceAll("_", " ") ?? "Team member"}</span></span>
                <ChevronDown className={cn("hidden size-3.5 text-muted-foreground transition-transform md:block", profileOpen && "rotate-180")} />
              </button>
              {profileOpen && (
                <div role="menu" className="absolute right-0 z-50 mt-2 w-72 overflow-hidden rounded-2xl border bg-popover text-popover-foreground shadow-2xl">
                  <div className="border-b bg-muted/35 p-4">
                    <div className="flex items-center gap-3"><Avatar name={user.fullName} className="size-10" /><div className="min-w-0"><p className="truncate text-sm font-semibold">{user.fullName}</p><p className="mt-0.5 truncate text-xs text-muted-foreground">{user.email}</p></div></div>
                    <div className="mt-3 flex items-center justify-between"><Badge variant="success"><Check className="size-3" />Active</Badge><span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">MedTech HQ</span></div>
                  </div>
                  <div className="p-2">
                    {hasPermission(user.permissions, "settings.view") && <Link role="menuitem" href="/settings" onClick={() => setProfileOpen(false)} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-xs font-medium hover:bg-muted"><SlidersHorizontal className="size-4 text-muted-foreground" />Workspace settings</Link>}
                    <button role="menuitem" onClick={toggleTheme} className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-xs font-medium hover:bg-muted">{theme === "dark" ? <Sun className="size-4 text-muted-foreground" /> : <Moon className="size-4 text-muted-foreground" />}Use {theme === "dark" ? "light" : "dark"} mode</button>
                  </div>
                  <div className="border-t p-2"><button role="menuitem" onClick={signOut} className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-xs font-semibold text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"><LogOut className="size-4" />Sign out</button></div>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-[1600px] p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
