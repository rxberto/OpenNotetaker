import "server-only";
import { auth } from "@/auth";

/** Signed-in user id, or null. Route handlers answer 401 themselves. */
export async function currentUserId(): Promise<string | null> {
  const session = await auth();
  return session?.user?.id ?? null;
}
