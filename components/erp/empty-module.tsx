import type { LucideIcon } from "lucide-react";
import { ArrowUpRight, CheckCircle2, Layers3, LockKeyhole } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/erp/page-header";

export function EmptyModule({ name, title, description, icon: Icon, planned }: {
  name: string;
  title: string;
  description: string;
  icon: LucideIcon;
  planned: string[];
}) {
  return (
    <>
      <PageHeader eyebrow={name} title={title} description={description} />
      <Card className="relative min-h-[520px] overflow-hidden">
        <div className="absolute inset-0 subtle-grid opacity-50" />
        <div className="absolute -right-28 -top-28 size-80 rounded-full bg-primary/10 blur-3xl" />
        <div className="relative mx-auto flex max-w-2xl flex-col items-center px-6 py-16 text-center sm:py-20">
          <div className="relative">
            <div className="absolute inset-0 scale-150 rounded-full bg-primary/10 blur-xl" />
            <div className="relative grid size-16 place-items-center rounded-2xl border border-primary/15 bg-secondary text-primary shadow-sm">
              <Icon className="size-7" />
            </div>
            <span className="absolute -right-2 -top-2 grid size-6 place-items-center rounded-full bg-emerald-500 text-white ring-4 ring-card"><CheckCircle2 className="size-3.5" /></span>
          </div>
          <Badge variant="neutral" className="mt-7 gap-1.5"><Layers3 className="size-3" />Phase 1 foundation ready</Badge>
          <h2 className="mt-5 font-display text-2xl font-bold tracking-[-0.035em]">{name} is ready for its next phase</h2>
          <p className="mt-3 max-w-lg text-sm leading-6 text-muted-foreground">The secure route, permissions, responsive layout, and design foundation are in place. Workflows and business data will be added only when this module enters development.</p>
          <div className="mt-8 grid w-full gap-3 text-left sm:grid-cols-2">
            {planned.map((item) => (
              <div key={item} className="flex items-center gap-3 rounded-xl border bg-card/80 p-3.5 shadow-sm backdrop-blur">
                <span className="grid size-8 place-items-center rounded-lg bg-muted text-muted-foreground"><ArrowUpRight className="size-4" /></span>
                <span className="text-xs font-semibold">{item}</span>
              </div>
            ))}
          </div>
          <div className="mt-8 flex items-center gap-2 text-[11px] text-muted-foreground"><LockKeyhole className="size-3.5 text-primary" />Access is already protected by role-based permissions.</div>
        </div>
      </Card>
    </>
  );
}
