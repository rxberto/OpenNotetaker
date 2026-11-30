import { loadWebEnv } from "@opennotetaker/config";
import { schema } from "@opennotetaker/db";
import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { isEmailAllowed } from "@/lib/allowlist";
import { getDb } from "@/lib/db";
import { emailHasShares } from "@/lib/server/sharing";

/**
 * Google login restricted to ALLOWED_EMAILS. JWT sessions, no Auth.js adapter tables:
 * OAuth tokens for Drive/Calendar are stored later, encrypted, in `integrations`.
 *
 * Guests: someone a recording was shared with can also sign in with Google, only to prove
 * their email. They get no user row and no userId, so the app, its API and its actions stay
 * closed to them; they only see the shared pages (/s/…, /shared).
 */
export const { handlers, auth, signIn, signOut } = NextAuth(() => {
  const env = loadWebEnv();
  return {
    secret: env.AUTH_SECRET,
    trustHost: true,
    // Shorter sessions: 7 days, refreshed daily while in use.
    session: { strategy: "jwt", maxAge: 7 * 24 * 60 * 60, updateAge: 24 * 60 * 60 },
    pages: { signIn: "/login", error: "/login" },
    providers: [Google({ clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET })],
    callbacks: {
      async signIn({ profile }) {
        if (profile?.email_verified !== true || !profile.email) return false;
        return (
          isEmailAllowed(profile.email, env.ALLOWED_EMAILS) || (await emailHasShares(profile.email))
        );
      },
      async jwt({ token, profile }) {
        if (profile?.email && !isEmailAllowed(profile.email, env.ALLOWED_EMAILS)) {
          // Guest: verified email only (see above).
          token.email = profile.email.toLowerCase();
          token.guest = true;
          return token;
        }
        if (profile?.email) {
          const email = profile.email.toLowerCase();
          const [user] = await getDb()
            .insert(schema.users)
            .values({ email, name: profile.name ?? null, timezone: env.DEFAULT_TIMEZONE })
            .onConflictDoUpdate({ target: schema.users.email, set: { name: profile.name ?? null } })
            .returning({ id: schema.users.id });
          // When the user actually authenticated with Google (used for step-up checks).
          token.authTime = Date.now();
          if (user) {
            await getDb()
              .insert(schema.userSettings)
              .values({ userId: user.id })
              .onConflictDoNothing();
            token.userId = user.id;
          }
        }
        return token;
      },
      session({ session, token }) {
        if (typeof token.userId === "string") session.user.id = token.userId;
        if (typeof token.authTime === "number") session.authTime = token.authTime;
        return session;
      },
    },
  };
});
