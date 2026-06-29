"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

const control = "h-10 w-full rounded-lg border bg-background px-3 text-sm outline-none focus:border-primary/40 focus:ring-2 focus:ring-primary/15";
const label = "mb-1.5 block text-xs font-semibold text-muted-foreground";

type TeamMember = { employeeId: string; fullName: string };
type Target = {
  id: string;
  employeeId: string;
  employeeName: string;
  metric: string;
  targetValue: number;
  currencyCode: string;
  periodStart: string;
  periodEnd: string;
  status: string;
};

async function jsonRequest(url: string, options: RequestInit) {
  const response = await fetch(url, { ...options, headers: { "Content-Type": "application/json", ...(options.headers || {}) } });
  const body = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error || "Request failed");
  return body;
}

export function TargetManager({ team, targets, dateFrom, dateTo }: { team: TeamMember[]; targets: Target[]; dateFrom: string; dateTo: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    try {
      await jsonRequest("/api/sales/performance/targets", { method: "POST", body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget).entries())) });
      toast.success("Target saved");
      event.currentTarget.reset();
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setBusy(true);
    try {
      await jsonRequest(`/api/sales/performance/targets?id=${id}`, { method: "DELETE" });
      toast.success("Target removed");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Delete failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="rounded-lg p-5">
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-base font-semibold">Targets</h2>
        <p className="text-xs text-muted-foreground">Set the period target used by achievement and team ranking.</p>
      </div>
      <form onSubmit={submit} className="mt-5 grid gap-3 lg:grid-cols-[1.2fr_1fr_130px_130px_130px_auto]">
        <label>
          <span className={label}>Employee</span>
          <select className={control} name="employee_id" required>
            {team.map((member) => <option key={member.employeeId} value={member.employeeId}>{member.fullName}</option>)}
          </select>
        </label>
        <label>
          <span className={label}>Metric</span>
          <select className={control} name="metric" defaultValue="confirmed_order_value">
            <option value="confirmed_order_value">Confirmed order value</option>
            <option value="quotation_value">Quotation value</option>
            <option value="accepted_quote_value">Accepted quote value</option>
            <option value="new_leads">New leads</option>
            <option value="new_customers">New customers</option>
            <option value="margin_amount">Margin amount</option>
          </select>
        </label>
        <label>
          <span className={label}>From</span>
          <Input type="date" name="period_start" defaultValue={dateFrom} required />
        </label>
        <label>
          <span className={label}>To</span>
          <Input type="date" name="period_end" defaultValue={dateTo} required />
        </label>
        <label>
          <span className={label}>Target</span>
          <Input type="number" min="0" step="0.01" name="target_value" required />
        </label>
        <div className="flex items-end">
          <Button className="w-full" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Save />}Save</Button>
        </div>
      </form>

      <div className="mt-5 overflow-x-auto rounded-lg border">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr><th className="px-4 py-3">Employee</th><th className="px-4 py-3">Metric</th><th className="px-4 py-3">Period</th><th className="px-4 py-3">Target</th><th className="px-4 py-3"></th></tr>
          </thead>
          <tbody className="divide-y">
            {targets.length ? targets.map((target) => (
              <tr key={target.id}>
                <td className="px-4 py-3 font-medium">{target.employeeName}</td>
                <td className="px-4 py-3 capitalize">{target.metric.replaceAll("_", " ")}</td>
                <td className="px-4 py-3 text-muted-foreground">{target.periodStart} to {target.periodEnd}</td>
                <td className="px-4 py-3 font-semibold">{Number(target.targetValue).toLocaleString()} {target.currencyCode}</td>
                <td className="px-4 py-3 text-right"><Button type="button" size="icon" variant="ghost" disabled={busy} onClick={() => remove(target.id)} aria-label="Delete target"><Trash2 /></Button></td>
              </tr>
            )) : <tr><td colSpan={5} className="px-4 py-8 text-center text-sm text-muted-foreground">No targets in this period.</td></tr>}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
