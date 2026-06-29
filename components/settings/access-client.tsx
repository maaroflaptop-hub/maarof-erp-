"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Link2, Loader2, MailPlus, Plus, ShieldX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

const control = "h-10 w-full rounded-lg border bg-background px-3 text-sm outline-none focus:border-primary/40 focus:ring-2 focus:ring-primary/15";
const label = "mb-1.5 block text-xs font-semibold text-muted-foreground";

type Profile = { id: string; full_name: string; job_title: string | null; roles: { id: string; name: string; display_name: string }[] };
type Employee = { id: string; full_name: string; work_email: string | null; user_id: string | null; department: string | null; status: string };
type Role = { id: string; name: string; display_name: string };

async function post(body: Record<string, unknown>) {
  const response = await fetch("/api/settings/access", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || "Access update failed");
  return data;
}

export function AccessManager({ profiles, employees, roles }: { profiles: Profile[]; employees: Employee[]; roles: Role[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function run(body: Record<string, unknown>, message: string, form?: HTMLFormElement) {
    setBusy(true);
    try {
      await post(body);
      toast.success(message);
      form?.reset();
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Access update failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-5 xl:grid-cols-2">
        <Card className="p-5">
          <h2 className="font-display font-semibold">Add role-based user</h2>
          <p className="mt-1 text-xs text-muted-foreground">Creates a Supabase invite, profile, optional employee link, and first RBAC role.</p>
          <form className="mt-5 grid gap-3 md:grid-cols-2" onSubmit={(event) => {
            event.preventDefault();
            run({ action: "invite", ...Object.fromEntries(new FormData(event.currentTarget).entries()) }, "Invite sent", event.currentTarget);
          }}>
            <label><span className={label}>Work email</span><Input name="email" type="email" required placeholder="name@company.com" /></label>
            <label><span className={label}>Full name</span><Input name="full_name" required /></label>
            <label><span className={label}>Employee</span><select className={control} name="employee_id"><option value="">No employee link</option>{employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.full_name}</option>)}</select></label>
            <label><span className={label}>Role</span><select className={control} name="role_id" required><option value="">Select role</option>{roles.map((role) => <option key={role.id} value={role.id}>{role.display_name}</option>)}</select></label>
            <div className="md:col-span-2"><Button className="w-full" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <MailPlus />}Add user</Button></div>
          </form>
        </Card>

        <Card className="p-5">
          <h2 className="font-display font-semibold">Link employee and assign role</h2>
          <p className="mt-1 text-xs text-muted-foreground">Use this for existing users who already have a profile.</p>
          <form className="mt-5 grid gap-3 md:grid-cols-2" onSubmit={(event) => {
            event.preventDefault();
            run({ action: "link_employee", ...Object.fromEntries(new FormData(event.currentTarget).entries()) }, "Employee linked", event.currentTarget);
          }}>
            <label><span className={label}>Profile</span><ProfileSelect profiles={profiles} /></label>
            <label><span className={label}>Employee</span><select className={control} name="employee_id" required>{employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.full_name}</option>)}</select></label>
            <div className="md:col-span-2"><Button className="w-full" variant="outline" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Link2 />}Link employee</Button></div>
          </form>
          <form className="mt-4 grid gap-3 md:grid-cols-2" onSubmit={(event) => {
            event.preventDefault();
            run({ action: "assign_role", ...Object.fromEntries(new FormData(event.currentTarget).entries()) }, "Role assigned", event.currentTarget);
          }}>
            <label><span className={label}>Profile</span><ProfileSelect profiles={profiles} /></label>
            <label><span className={label}>Role</span><select className={control} name="role_id" required>{roles.map((role) => <option key={role.id} value={role.id}>{role.display_name}</option>)}</select></label>
            <div className="md:col-span-2"><Button className="w-full" variant="secondary" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Plus />}Assign role</Button></div>
          </form>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="border-b px-5 py-4">
          <h2 className="font-display font-semibold">Current access</h2>
          <p className="mt-1 text-xs text-muted-foreground">Profiles, roles, and employee links inside this company.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr><th className="px-5 py-3">Profile</th><th className="px-5 py-3">Linked employee</th><th className="px-5 py-3">Roles</th><th className="px-5 py-3"></th></tr>
            </thead>
            <tbody className="divide-y">
              {profiles.map((profile) => {
                const employee = employees.find((item) => item.user_id === profile.id);
                return (
                  <tr key={profile.id}>
                    <td className="px-5 py-4"><p className="font-semibold">{profile.full_name}</p><p className="text-xs text-muted-foreground">{profile.job_title || "Team member"}</p></td>
                    <td className="px-5 py-4">{employee ? <><p>{employee.full_name}</p><p className="text-xs text-muted-foreground">{employee.department || "No department"} · {employee.work_email || "No email"}</p></> : <span className="text-muted-foreground">Not linked</span>}</td>
                    <td className="px-5 py-4"><div className="flex flex-wrap gap-2">{profile.roles.length ? profile.roles.map((role) => <span key={role.id} className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold text-secondary-foreground">{role.display_name}<button disabled={busy} onClick={() => run({ action: "remove_role", profile_id: profile.id, role_id: role.id }, "Role removed")} aria-label={`Remove ${role.display_name}`}><ShieldX className="size-3" /></button></span>) : <span className="text-muted-foreground">No role</span>}</div></td>
                    <td className="px-5 py-4 text-right text-xs text-muted-foreground">{employee?.status || ""}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function ProfileSelect({ profiles }: { profiles: Profile[] }) {
  return <select className={control} name="profile_id" required>{profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.full_name}</option>)}</select>;
}
