import Link from "next/link";
import { FileQuestion } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return <main className="grid min-h-screen place-items-center p-6"><div className="text-center"><FileQuestion className="mx-auto size-12 text-primary" /><h1 className="mt-5 font-display text-3xl font-bold">Page not found</h1><p className="mt-2 text-sm text-muted-foreground">The workspace page you requested does not exist.</p><Link href="/dashboard" className={`${buttonVariants()} mt-6`}>Go to dashboard</Link></div></main>;
}
