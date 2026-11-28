import { PlaudAuthError } from "@opennotetaker/providers";
import { NextResponse } from "next/server";
import { completePlaudConnect, PlaudConnectError } from "@/lib/server/plaud";
import { currentUserId } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/** Plaud sends the browser back here after sign-in (?code&state). */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const base = process.env.AUTH_URL ?? url.origin;
  const back = (result: string) =>
    NextResponse.redirect(new URL(`/settings?plaud=${result}#sources`, base));
  const userId = await currentUserId();
  if (!userId) return NextResponse.redirect(new URL("/login", base));
  try {
    await completePlaudConnect(userId, url.searchParams);
    return back("connected");
  } catch (err) {
    if (err instanceof PlaudConnectError)
      return back(err.message === "denied" ? "denied" : "error");
    if (err instanceof PlaudAuthError) return back("error");
    throw err;
  }
}
