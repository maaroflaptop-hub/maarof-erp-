import type { Metadata } from "next";
import { Suspense } from "react";
import { Activity, BarChart3, Boxes, CheckCircle2, ShieldCheck } from "lucide-react";
import { Brand } from "@/components/brand";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_.95fr]">
      <section className="relative hidden overflow-hidden bg-[#075f5a] p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute inset-0 opacity-20 subtle-grid" />
        <div className="absolute -right-32 -top-24 size-[32rem] rounded-full bg-teal-300/20 blur-3xl" />
        <div className="absolute -bottom-44 -left-20 size-[30rem] rounded-full bg-emerald-200/15 blur-3xl" />
        <div className="relative"><Brand inverse /></div>
        <div className="relative max-w-xl">
          <span className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-teal-50 backdrop-blur">
            <ShieldCheck className="size-3.5" /> Secure, unified operations
          </span>
          <h1 className="font-display text-5xl font-bold leading-[1.08] tracking-[-0.045em]">
            One pulse for your entire MedTech business.
          </h1>
          <p className="mt-6 max-w-lg text-lg leading-relaxed text-teal-50/75">
            People, finance, sales, and fulfilment—connected by one source of truth.
          </p>
          <div className="mt-10 grid grid-cols-3 gap-3">
            {[
              [BarChart3, "Live insight"],
              [Boxes, "One workspace"],
              [CheckCircle2, "Always auditable"],
            ].map(([Icon, label]) => {
              const FeatureIcon = Icon as typeof Activity;
              return <div key={label as string} className="rounded-2xl border border-white/10 bg-white/[.07] p-4 backdrop-blur"><FeatureIcon className="mb-3 size-5 text-teal-200" /><p className="text-sm font-semibold">{label as string}</p></div>;
            })}
          </div>
        </div>
        <p className="relative text-xs text-white/45">Protected by enterprise-grade access controls and row-level security.</p>
      </section>

      <section className="flex items-center justify-center bg-card px-6 py-12">
        <div className="w-full max-w-[420px]">
          <div className="mb-10 lg:hidden"><Brand /></div>
          <div className="mb-8">
            <p className="mb-2 text-sm font-semibold text-primary">WELCOME BACK</p>
            <h2 className="font-display text-3xl font-bold tracking-[-0.035em]">Sign in to Kaashify</h2>
            <p className="mt-2 text-sm text-muted-foreground">Use your MedTech workspace credentials to continue.</p>
          </div>
          <Suspense fallback={null}><LoginForm /></Suspense>
          <p className="mt-8 text-center text-xs leading-relaxed text-muted-foreground">
            By continuing, you agree to your organization&apos;s security and acceptable use policies.
          </p>
        </div>
      </section>
    </div>
  );
}
