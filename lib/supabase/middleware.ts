import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { DEMO_COOKIE, DEMO_ROLE_IDS, isDemoLoginEnabled } from "@/lib/auth/demo";

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const pathname = request.nextUrl.pathname;
  const protectedRoute = ["/dashboard", "/hr", "/leave", "/finance", "/sales", "/shipping", "/reports", "/settings"].some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );

  const demoRole = request.cookies.get(DEMO_COOKIE)?.value;
  const demoActive = isDemoLoginEnabled() && Boolean(demoRole && (DEMO_ROLE_IDS as readonly string[]).includes(demoRole));
  if (demoActive && pathname === "/login") return NextResponse.redirect(new URL("/dashboard", request.url));
  if (demoActive) return response;
  if (!url || !key) {
    return protectedRoute ? NextResponse.redirect(new URL("/login", request.url)) : response;
  }

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  const { data: { user } } = await supabase.auth.getUser();

  function redirectWithCookies(path: string) {
    const redirectResponse = NextResponse.redirect(new URL(path, request.url));
    response.cookies.getAll().forEach((cookie) => redirectResponse.cookies.set(cookie));
    return redirectResponse;
  }

  if (!user && protectedRoute) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", `${pathname}${request.nextUrl.search}`);
    const redirectResponse = NextResponse.redirect(login);
    response.cookies.getAll().forEach((cookie) => redirectResponse.cookies.set(cookie));
    return redirectResponse;
  }
  if (user && pathname === "/login") {
    const next = request.nextUrl.searchParams.get("next");
    return redirectWithCookies(next?.startsWith("/") ? next : "/dashboard");
  }
  return response;
}
