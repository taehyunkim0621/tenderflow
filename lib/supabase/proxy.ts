import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabasePublishableKey, supabaseUrl } from "@/lib/supabase/env";

// Pages that need a login. "/tenders" also covers "/tenders/<id>".
const PROTECTED_PATHS = ["/tenders", "/my-tenders", "/notifications", "/documents", "/quote-files", "/team", "/builder", "/company", "/account", "/home"];

// Pages that only make sense when you are NOT logged in.
const SIGNED_OUT_PATHS = ["/login", "/signup"];

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
}

// Called by proxy.ts on every page request. It does two things:
//  1. Keeps the session fresh: if the access token is about to expire, swap it for a
//     new one (using the refresh token) and put the new cookies on the response.
//  2. Sends visitors who are not logged in away from protected pages, and logged-in
//     visitors away from the login and signup pages (an early, fast redirect).
//     The data layer checks again; see lib/current-organisation.ts.
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  let cacheHeaders: Record<string, string> = {};

  const supabase = createServerClient(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        // 1. Update the request, so pages rendered during THIS request see the new session.
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        // 2. Send the new cookies to the browser.
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
        // 3. Supabase also sends cache headers so no CDN stores a response that has cookies.
        cacheHeaders = headers;
        Object.entries(headers).forEach(([key, value]) =>
          response.headers.set(key, value),
        );
      },
    },
  });

  // Verifies the token's signature and refreshes it if needed.
  const { data } = await supabase.auth.getClaims();

  const { pathname } = request.nextUrl;

  // Sends the visitor to another page, keeping anything Supabase set on the way.
  function redirectTo(path: string, next?: string) {
    const url = request.nextUrl.clone();
    url.pathname = path;
    url.search = "";
    // Remembered, so that logging in can return the visitor to the page they asked for.
    if (next) url.searchParams.set("next", next);

    const redirect = NextResponse.redirect(url);
    // If Supabase just refreshed or cleared a session, the browser must still hear about it.
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    Object.entries(cacheHeaders).forEach(([key, value]) =>
      redirect.headers.set(key, value),
    );
    return redirect;
  }

  if (!data && isProtectedPath(pathname)) return redirectTo("/login", pathname + request.nextUrl.search);

  // GET only (opening a page). The login and signup forms POST to these same
  // addresses, and redirecting that would interrupt the Server Action.
  // An invite link is let through, so the signup page can say "log out first".
  const isInviteLink = pathname === "/signup" && request.nextUrl.searchParams.has("invite");
  if (data && request.method === "GET" && SIGNED_OUT_PATHS.includes(pathname) && !isInviteLink) {
    return redirectTo("/home");
  }

  return response;
}
