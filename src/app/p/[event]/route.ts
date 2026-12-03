import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import {
  isValidPresenterKey,
  PRESENTER_COOKIE_MAX_AGE_SEC,
  presenterCookieName,
} from "@/app/_lib/security";
import { getEnv } from "@/server/env";
import { getLiveEvent } from "@/server/overrides";

/**
 * Projector link entry point: /p/<event>?key=<presenter key>.
 * Moves the key into an httpOnly cookie and redirects to the clean
 * /present/<event> URL, so the key is never visible on the projected screen
 * and a page refresh (F5) keeps working.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ event: string }> }
): Promise<Response> {
  const { event: slug } = await context.params;
  const key = request.nextUrl.searchParams.get("key") ?? "";

  const live = await getLiveEvent(slug);
  let valid = false;
  try {
    valid = Boolean(live) && isValidPresenterKey(key, getEnv().ADMIN_KEY, slug);
  } catch {
    valid = false;
  }

  if (!live || !valid) {
    return new Response("Sayfa bulunamadı.", {
      status: 404,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

  const cookieStore = await cookies();
  cookieStore.set(presenterCookieName(live.event.slug), key, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: PRESENTER_COOKIE_MAX_AGE_SEC,
  });

  return new Response(null, {
    status: 303,
    headers: {
      Location: `/present/${encodeURIComponent(live.event.slug)}`,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
