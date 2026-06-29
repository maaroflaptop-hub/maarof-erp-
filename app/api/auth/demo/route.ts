import { NextResponse } from "next/server";
import { DEMO_COOKIE, DEMO_ROLE_IDS, isDemoLoginEnabled } from "@/lib/auth/demo";

export async function POST(request: Request) {
  if (!isDemoLoginEnabled()) {
    return NextResponse.json({ error: "Demo logins are disabled." }, { status: 403 });
  }

  let role = new URL(request.url).searchParams.get("role");
  if (!role) {
    const text = await request.text().catch(() => "");
    try {
      const body = JSON.parse(text) as { role?: string } | string;
      role = typeof body === "string" ? body : body.role ?? null;
    } catch {
      role = new URLSearchParams(text).get("role") || text.trim();
    }
  }
  if (!role || !(DEMO_ROLE_IDS as readonly string[]).includes(role)) {
    return NextResponse.json({ error: "Unknown demo role." }, { status: 400 });
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(DEMO_COOKIE, role, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 8,
  });
  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(DEMO_COOKIE, "", {
    path: "/",
    maxAge: 0,
    expires: new Date(0),
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
  return response;
}
