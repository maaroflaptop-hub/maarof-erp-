import { AppShell } from "@/components/erp/app-shell";
import { requireUser } from "@/lib/auth/session";

export default async function ErpLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return <AppShell user={user}>{children}</AppShell>;
}
