import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { accountsConfigured, authSecret } from "@/lib/auth-config";
import { db, schema } from "@/lib/db";

function createAuth() {
  return betterAuth({
      secret: authSecret(),
      ...(process.env.BETTER_AUTH_URL ? { baseURL: process.env.BETTER_AUTH_URL } : {}),
      database: drizzleAdapter(db, {
        provider: "pg",
        schema: {
          user: schema.authUser,
          session: schema.authSession,
          account: schema.authAccount,
          verification: schema.authVerification,
        },
      }),
      emailAndPassword: {
        enabled: true,
        requireEmailVerification: false,
        minPasswordLength: 8,
        maxPasswordLength: 128,
      },
      rateLimit: {
        enabled: process.env.NODE_ENV === "production",
      },
      session: {
        cookieCache: {
          enabled: true,
          maxAge: 5 * 60,
        },
      },
      trustedOrigins: [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "https://sage-study-tutor.vercel.app",
      ],
      plugins: [nextCookies()],
  });
}

let authInstance: ReturnType<typeof createAuth> | undefined;

export function getAuth() {
  if (!accountsConfigured()) {
    throw new Error("Accounts are not configured.");
  }
  return (authInstance ??= createAuth());
}
