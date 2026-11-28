import "next-auth";

declare module "next-auth" {
  interface Session {
    /** ms epoch of the last real Google sign-in (step-up auth for sensitive settings). */
    authTime?: number;
    user: { id?: string; name?: string | null; email?: string | null; image?: string | null };
  }
}

declare module "@auth/core/jwt" {
  interface JWT {
    userId?: string;
    authTime?: number;
  }
}
