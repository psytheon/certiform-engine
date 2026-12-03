import type { NextRequest } from "next/server";
import { isValidPresenterKey, presenterCookieName } from "@/app/_lib/security";
import {
  currentSlot,
  makeToken,
  secondsUntilNextSlot,
  windowState,
} from "@/core/gate";
import { getEnv } from "@/server/env";
import { getLiveEvent } from "@/server/overrides";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ event: string }> }
): Promise<Response> {
  try {
    const env = getEnv();
    const { event: slug } = await context.params;
    // Projector screens send the per-event key as a cookie; ops scripts as a header.
    const presentedKey =
      request.headers.get("x-presenter-key") ??
      request.cookies?.get(presenterCookieName(slug))?.value ??
      "";

    if (!isValidPresenterKey(presentedKey, env.ADMIN_KEY, slug)) {
      return Response.json(
        { error: "Yetkisiz erişim." },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const live = await getLiveEvent(slug);
    if (!live) {
      return Response.json(
        { error: "Etkinlik bulunamadı." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const { event } = live;
    const override = live.override ?? null;
    const nowMs = Date.now();
    const state = windowState(event, nowMs);

    if (!event.gate.rotatingQr) {
      return Response.json(
        {
          token: null,
          periodSec: 0,
          secondsLeft: 0,
          windowState: state,
          override,
        },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    const periodSec = event.gate.rotatingQr.periodSec;
    const slot = currentSlot(nowMs, periodSec);
    const token = makeToken(env.QR_SECRET, event.slug, slot);
    const secondsLeft = secondsUntilNextSlot(nowMs, periodSec);

    return Response.json(
      {
        token,
        periodSec,
        secondsLeft,
        windowState: state,
        override,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("[api/present/token] Failed to issue presenter token:", error);
    return Response.json(
      { error: "Sunucu hatası." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
