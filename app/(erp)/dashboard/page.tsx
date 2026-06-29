import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowRight, BriefcaseBusiness, CalendarDays, Check, FileChartColumn, LockKeyhole, PackageCheck, ShieldCheck, Sparkles, UsersRound, WalletCards } from "lucide-react";
import { PageHeader } from "@/components/erp/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { hasPermission, type Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";

const modules: { label: string; detail: string; href: string; icon: LucideIcon; permission: Permission }[] = [
  { label: "People & HR", detail: "People operations", href: "/hr", icon: UsersRound, permission: "hr.view" },
  { label: "Calendar", detail: "Meetings, work, leave", href: "/sales/calendar", icon: CalendarDays, permission: "calendar.view" },
  { label: "Finance", detail: "Financial operations", href: "/finance", icon: WalletCards, permission: "finance.view" },
  { label: "Sales", detail: "Commercial workspace", href: "/sales", icon: BriefcaseBusiness, permission: "sales.view" },
  { label: "Shipping", detail: "Delivery operations", href: "/shipping", icon: PackageCheck, permission: "shipping.view" },
  { label: "Reports", detail: "Business intelligence", href: "/reports", icon: FileChartColumn, permission: "reports.view" },
];

export default async function DashboardPage() {
  const user = await requirePermission("dashboard.view");
  const visibleModules = modules.filter((module) => hasPermission(user.permissions, module.permission));
  const firstName = user.fullName.split(" ")[0];

  return (
    <>
      <PageHeader title={`Welcome back, ${firstName}`} description="Your MedTech workspace is secure, connected, and ready to grow." />

      <Card className="relative overflow-hidden border-primary/15 bg-gradient-to-br from-[#0a6a64] via-[#0b766f] to-[#0a5a56] text-white">
        <div className="absolute inset-0 subtle-grid opacity-30" />
        <div className="absolute -right-20 -top-36 size-96 rounded-full bg-teal-200/20 blur-3xl" />
        <div className="relative grid gap-10 p-6 sm:p-8 lg:grid-cols-[1.4fr_.6fr] lg:items-center lg:p-10">
          <div>
            <Badge className="bg-white/12 text-teal-50"><Sparkles className="size-3" />Phase 1 foundation</Badge>
            <h2 className="mt-5 max-w-2xl font-display text-3xl font-bold leading-tight tracking-[-0.04em] sm:text-4xl">One beautifully simple home for every part of MedTech.</h2>
            <p className="mt-4 max-w-xl text-sm leading-6 text-teal-50/75">Authentication, permissions, navigation, responsive layouts, and shared design standards are online. Business workflows will be introduced module by module.</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[.08] p-5 backdrop-blur">
            <div className="flex items-center justify-between"><span className="text-xs font-semibold text-white/65">Workspace status</span><span className="size-2 rounded-full bg-emerald-300 shadow-[0_0_0_5px_rgba(110,231,183,.12)]" /></div>
            <p className="mt-3 font-display text-2xl font-bold">Foundation ready</p>
            <div className="mt-5 space-y-3 text-xs text-white/70">{["Supabase authentication", "Role-based access", "Protected application routes"].map((item) => <div key={item} className="flex items-center gap-2"><span className="grid size-5 place-items-center rounded-full bg-white/10 text-emerald-200"><Check className="size-3" /></span>{item}</div>)}</div>
          </div>
        </div>
      </Card>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.5fr_.75fr]">
        <Card>
          <CardHeader><CardTitle>Module workspace</CardTitle><p className="text-xs text-muted-foreground">Open the areas available to your role</p></CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visibleModules.map((module) => (
              <Link key={module.href} href={module.href} className="group flex min-h-32 flex-col justify-between rounded-xl border bg-card p-4 transition hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-lg">
                <span className="grid size-10 place-items-center rounded-xl bg-secondary text-primary"><module.icon className="size-5" /></span>
                <span className="mt-5 flex items-end justify-between"><span><span className="block text-sm font-semibold">{module.label}</span><span className="mt-1 block text-[11px] text-muted-foreground">{module.detail}</span></span><ArrowRight className="size-4 -translate-x-1 text-muted-foreground opacity-0 transition group-hover:translate-x-0 group-hover:text-primary group-hover:opacity-100" /></span>
              </Link>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Security posture</CardTitle><p className="text-xs text-muted-foreground">Protection at every layer</p></CardHeader>
          <CardContent className="space-y-3">
            <Status icon={LockKeyhole} title="Route protection" detail="Authenticated sessions only" />
            <Status icon={ShieldCheck} title="Permission system" detail={`${user.roles.length || 1} active role${user.roles.length === 1 ? "" : "s"}`} />
            <Status icon={UsersRound} title="Tenant boundary" detail="MedTech HQ workspace" />
            <div className="mt-4 rounded-xl bg-muted/60 p-3 text-[11px] leading-5 text-muted-foreground">Your visible modules are calculated from the permissions attached to your Supabase role.</div>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function Status({ icon: Icon, title, detail }: { icon: LucideIcon; title: string; detail: string }) {
  return <div className="flex items-center gap-3 rounded-xl border p-3"><span className="grid size-9 place-items-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"><Icon className="size-4" /></span><span className="flex-1"><span className="block text-xs font-semibold">{title}</span><span className="mt-0.5 block text-[10px] text-muted-foreground">{detail}</span></span><span className="size-2 rounded-full bg-emerald-500" /></div>;
}
