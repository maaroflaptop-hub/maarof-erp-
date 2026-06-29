import Link from "next/link";
import { ShieldX } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

export default function UnauthorizedPage() {
  return <main className="grid min-h-screen place-items-center p-6"><div className="max-w-md text-center"><ShieldX className="mx-auto size-12 text-primary" /><h1 className="mt-5 font-display text-3xl font-bold">Access restricted</h1><p className="mt-3 text-muted-foreground">Your role does not include permission for this area. If this seems wrong, contact a workspace administrator.</p><Link href="/dashboard" className={`${buttonVariants()} mt-6`}>Return to dashboard</Link></div></main>;
}
