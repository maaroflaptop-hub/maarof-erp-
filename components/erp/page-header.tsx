import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PageHeader({ eyebrow, title, description, action, secondaryAction }: { eyebrow?: string; title: string; description: string; action?: { label: string; icon?: React.ReactNode }; secondaryAction?: { label: string; icon?: React.ReactNode } }) {
  return (
    <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div>
        {eyebrow && <p className="mb-2 flex items-center gap-1 text-[11px] font-bold uppercase tracking-[.16em] text-primary">Kaashify <ChevronRight className="size-3" /> {eyebrow}</p>}
        <h1 className="font-display text-2xl font-bold tracking-[-0.035em] sm:text-[28px]">{title}</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>
      </div>
      {(action || secondaryAction) && <div className="flex gap-2">{secondaryAction && <Button variant="outline">{secondaryAction.icon}{secondaryAction.label}</Button>}{action && <Button>{action.icon}{action.label}</Button>}</div>}
    </div>
  );
}
