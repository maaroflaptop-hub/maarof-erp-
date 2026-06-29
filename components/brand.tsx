import Link from "next/link";
import { Activity } from "lucide-react";
import { cn } from "@/lib/utils";

export function Brand({ compact = false, inverse = false }: { compact?: boolean; inverse?: boolean }) {
  return (
    <Link href="/dashboard" className="flex items-center gap-3" aria-label="Kaashify ERP home">
      <span className={cn("grid size-9 place-items-center rounded-xl shadow-sm", inverse ? "bg-white text-primary" : "bg-primary text-white")}>
        <Activity className="size-5" strokeWidth={2.5} />
      </span>
      {!compact && (
        <span className="leading-none">
          <span className={cn("block font-display text-lg font-extrabold tracking-[-0.04em]", inverse ? "text-white" : "text-foreground")}>Kaashify</span>
          <span className={cn("mt-1 block text-[9px] font-bold uppercase tracking-[0.22em]", inverse ? "text-white/60" : "text-muted-foreground")}>MedTech ERP</span>
        </span>
      )}
    </Link>
  );
}
