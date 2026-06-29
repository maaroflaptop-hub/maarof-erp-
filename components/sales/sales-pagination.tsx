import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export function SalesPagination({ page, count, pageSize = 25, params }: { page: number; count: number; pageSize?: number; params: Record<string, string | undefined> }) {
  const pages = Math.max(1, Math.ceil(count / pageSize));
  if (pages <= 1) return null;
  const href = (next: number) => `?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).filter((item): item is [string, string] => Boolean(item[1]))), page: String(next) })}`;
  return <div className="mt-5 flex items-center justify-between text-xs text-muted-foreground"><span>Page {page} of {pages}</span><div className="flex gap-2">{page > 1 && <Link href={href(page - 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>Previous</Link>}{page < pages && <Link href={href(page + 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>Next</Link>}</div></div>;
}
