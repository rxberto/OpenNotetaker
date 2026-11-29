import { GoogleAuthError } from "@opennotetaker/providers";
import { NextResponse } from "next/server";
import { completeGoogleConnect, GoogleConnectError } from "@/lib/server/google-drive";
import { currentUserId } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/** Google sends the browser back here after the Drive consent (?code&state). */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const base = process.env.AUTH_URL ?? url.origin;
  const back = (result: string) =>
    NextResponse.redirect(new URL(`/settings?drive=${result}#drive`, base));
  const userId = await currentUserId();
  if (!userId) return NextResponse.redirect(new URL("/login", base));
  try {
    await completeGoogleConnect(userId, url.searchParams);
    return back("connected");
  } catch (err) {
    if (err instanceof GoogleConnectError)
      return back(err.message === "denied" ? "denied" : "error");
    if (err instanceof GoogleAuthError)
      return back(err.message.includes("not granted") ? "scope" : "error");
    throw err;
  }
}
