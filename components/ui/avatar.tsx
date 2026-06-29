import { cn, initials } from "@/lib/utils";

export function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <div className={cn("grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-primary to-teal-400 text-xs font-bold text-white ring-2 ring-card", className)}>
      {initials(name)}
    </div>
  );
}
