import { loadWebEnv } from "@opennotetaker/config";
import { schema } from "@opennotetaker/db";
import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { isEmailAllowed } from "@/lib/allowlist";
import { getDb } from "@/lib/db";

/**
 * Google login restricted to ALLOWED_EMAILS. JWT sessions, no Auth.js adapter tables:
 * OAuth tokens for Drive/Calendar are stored later, encrypted, in `integrations`.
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
      signIn({ profile }) {
        return (
          profile?.email_verified === true && isEmailAllowed(profile.email, env.ALLOWED_EMAILS)
        );
      },
      async jwt({ token, profile }) {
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
