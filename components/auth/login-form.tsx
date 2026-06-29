"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff, Loader2, LockKeyhole, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DEMO_ROLES } from "@/lib/auth/demo";
import { createClient } from "@/lib/supabase/client";

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState<string | null>(null);
  const [error, setError] = useState("");
  const demoEnabled = process.env.NODE_ENV !== "production" ||
    process.env.NEXT_PUBLIC_DEMO_MODE === "true" ||
    process.env.NEXT_PUBLIC_ENABLE_DEMO_LOGINS === "true";

  async function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      const supabase = createClient();
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: String(form.get("email")),
        password: String(form.get("password")),
      });
      if (authError) throw authError;
      const next = searchParams.get("next");
      router.replace(next?.startsWith("/") ? next : "/dashboard");
      router.refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to sign in";
      setError(message.includes("Supabase environment")
        ? "Login is not connected yet. Add Supabase URL and anon key, or use a demo login."
        : message);
      setLoading(false);
    }
  }

  async function signInDemo(role: string) {
    setDemoLoading(role);
    setError("");
    try {
      const response = await fetch("/api/auth/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });
      const result = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) throw new Error(result?.error || "Unable to start demo session");
      const next = searchParams.get("next");
      router.replace(next?.startsWith("/") ? next : "/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to start demo session");
      setDemoLoading(null);
    }
  }

  return (
    <form onSubmit={signIn} className="space-y-5">
      <div className="space-y-2">
        <label htmlFor="email" className="text-sm font-semibold">Work email</label>
        <div className="relative">
          <Mail className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input id="email" name="email" type="email" autoComplete="email" required placeholder="you@medtech.com" className="h-11 pl-10" />
        </div>
      </div>
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label htmlFor="password" className="text-sm font-semibold">Password</label>
          <button type="button" className="text-xs font-semibold text-primary hover:underline">Forgot password?</button>
        </div>
        <div className="relative">
          <LockKeyhole className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input id="password" name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" required className="h-11 px-10" />
          <button type="button" onClick={() => setShowPassword((value) => !value)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-label={showPassword ? "Hide password" : "Show password"}>
            {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-700">{error}</p>}
      <Button className="h-11 w-full" disabled={loading || Boolean(demoLoading)}>{loading && <Loader2 className="animate-spin" />}{loading ? "Signing in..." : "Sign in securely"}</Button>
      {demoEnabled && (
        <div className="rounded-xl border bg-muted/30 p-3">
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="text-xs font-semibold text-muted-foreground">Demo logins</p>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">No password</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {DEMO_ROLES.map((role) => (
              <Button
                key={role.id}
                type="button"
                variant="outline"
                className="h-9 justify-start px-3 text-xs"
                disabled={loading || Boolean(demoLoading)}
                onClick={() => signInDemo(role.id)}
              >
                {demoLoading === role.id && <Loader2 className="animate-spin" />}
                {role.label}
              </Button>
            ))}
          </div>
        </div>
      )}
    </form>
  );
}
