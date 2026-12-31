import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { roleForPath } from "@/lib/roles";
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from "@/lib/env";

/**
 * Keeps the Supabase session cookie fresh on every request and turns away
 * users with no session at all. The real role check happens in each dashboard
 * layout on the server, because middleware must never be the only guard.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const pathname = request.nextUrl.pathname;
  const needsRole = roleForPath(pathname);
  // "/" is the public landing page for a visitor with no session, and sends a
  // signed-in user on to their dashboard. Either way it must reach the page,
  // so it is the one path outside a role that needs no session.
  const needsSession = needsRole !== null;

  // Without configuration nobody can be signed in, so a dashboard request is
  // turned away here. Doing it in the proxy keeps the answer a real redirect
  // rather than an empty streamed shell, and the login screen then explains
  // what is missing.
  if (!isSupabaseConfigured()) {
    if (needsSession) return NextResponse.redirect(new URL("/login", request.url));
    return response;
  }

  const supabase = createServerClient(supabaseUrl(), supabaseAnonKey(), {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  let user = null;
  try {
    const result = await supabase.auth.getUser();
    user = result.data.user;
  } catch {
    // Supabase unreachable. Treat as signed out rather than failing the request.
    user = null;
  }

  if (!user && needsSession) {
    const url = new URL("/login", request.url);
    if (pathname !== "/") url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  return response;
}
