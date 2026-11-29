import { GoogleAuthError } from "@opennotetaker/providers";
import { NextResponse } from "next/server";
import { completeGoogleConnect, GoogleConnectError } from "@/lib/server/google";
import { currentUserId } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/** Google sends the browser back here after the Drive consent (?code&state). */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const base = process.env.AUTH_URL ?? url.origin;
  const back = (result: string, service = "drive") =>
    NextResponse.redirect(
      new URL(
        `/settings?google=${result}&service=${service}#${service === "calendar" ? "gcal" : "drive"}`,
        base,
      ),
    );
  const userId = await currentUserId();
  if (!userId) return NextResponse.redirect(new URL("/login", base));
  try {
    return back("connected", await completeGoogleConnect(userId, url.searchParams));
  } catch (err) {
    if (err instanceof GoogleConnectError)
      return back(err.message === "denied" ? "denied" : "error");
    if (err instanceof GoogleAuthError)
      return back(err.message.includes("not granted") ? "scope" : "error");
    throw err;
  }
}
