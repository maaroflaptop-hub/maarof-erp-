"use client";

import { useEffect } from "react";
import { CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return <main className="grid min-h-screen place-items-center p-6"><div className="max-w-md text-center"><CircleAlert className="mx-auto size-12 text-red-500" /><h1 className="mt-5 font-display text-3xl font-bold">Something went wrong</h1><p className="mt-2 text-sm text-muted-foreground">The incident has been recorded. You can safely retry this page.</p><Button className="mt-6" onClick={reset}>Try again</Button></div></main>;
}
