import { getCurrentUser } from "@/lib/auth/session";
import { hasPermission, type Permission } from "@/lib/auth/permissions";

export async function authorizeApi(permission: Permission) {
  const user = await getCurrentUser();
  if (!user) return { error: Response.json({ error: "Unauthenticated" }, { status: 401 }) } as const;
  if (!hasPermission(user.permissions, permission)) return { error: Response.json({ error: "Forbidden" }, { status: 403 }) } as const;
  return { user } as const;
}

export async function authorizeAny(permissions: Permission[]) {
  const user = await getCurrentUser();
  if (!user) return { error: Response.json({ error: "Unauthenticated" }, { status: 401 }) } as const;
  if (!permissions.some((permission) => hasPermission(user.permissions, permission))) return { error: Response.json({ error: "Forbidden" }, { status: 403 }) } as const;
  return { user } as const;
}
