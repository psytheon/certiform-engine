import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import {
  newSession,
  sessionCookieName,
  signSession,
  verifyToken,
  windowState,
} from "@/core/gate";
import { getEnv } from "@/server/env";
import { getLiveEvent } from "@/server/overrides";

function redirect303(location: string): Response {
  return new Response(null, {
    status: 303,
    headers: {
      Location: location,
      "Cache-Control": "no-store",
    },
  });
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ event: string }> }
): Promise<Response> {
  const { event: slug } = await context.params;
  const live = await getLiveEvent(slug);
  const event = live?.event;

  if (!event) {
    return new Response("Etkinlik bulunamadı.", {
      status: 404,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

  const eventPath = `/e/${encodeURIComponent(event.slug)}`;

  if (!event.gate.rotatingQr) {
    return redirect303(eventPath);
  }

  const nowMs = Date.now();
  if (windowState(event, nowMs) !== "open") {
    return redirect303(eventPath);
  }

  const token = request.nextUrl.searchParams.get("t") ?? "";

  try {
    const env = getEnv();
    const isValid = verifyToken(
      env.QR_SECRET,
      event.slug,
      token,
      nowMs,
      event.gate.rotatingQr.periodSec
    );

    if (!isValid) {
      return redirect303(`${eventPath}?expired=1`);
    }

    const sessionMin = event.gate.rotatingQr.sessionMin;
    const payload = newSession(event.slug, nowMs, sessionMin);
    const signedCookie = signSession(env.SESSION_SECRET, payload);

    const cookieStore = await cookies();
    cookieStore.set(sessionCookieName(event.slug), signedCookie, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: sessionMin * 60,
    });

    return redirect303(eventPath);
  } catch (error) {
    console.error("[e/enter] Failed to process QR gate entry:", error);
    return redirect303(`${eventPath}?expired=1`);
  }
}
