import { betterAuth } from "better-auth";
import { Kysely } from "kysely";
import { D1Dialect } from "kysely-d1";
import type { Env } from "../env";

export function createAuth(env: Env) {
  return betterAuth({
    database: {
      db: new Kysely({ dialect: new D1Dialect({ database: env.DB }) }),
      type: "sqlite",
    },
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    basePath: "/api/auth",
    emailAndPassword: { enabled: true },
    user: {
      deleteUser: { enabled: true },
    },
    socialProviders: {
      github: {
        clientId: env.GITHUB_CLIENT_ID,
        clientSecret: env.GITHUB_CLIENT_SECRET,
      },
      google: {
        clientId: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
      },
    },
    advanced: {
      database: { transaction: false },
      // Cloudflare sets this one itself. Without it the limit on sign-in tries sees no address.
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    },
    databaseHooks: {
      account: { create: { before: (account) => resetUnprovenSignIns(env, account) } },
    },
  });
}

/**
 * Sign-up doesn't wait for the email to be verified, so an account may exist
 * whose address nobody has proven to own. The first verified social login
 * proves it: from then on that login is the only way in. Earlier passwords,
 * other logins and open sessions go before the new login is stored, so if this
 * fails nothing is linked. Better Auth then marks the email verified.
 */
async function resetUnprovenSignIns(env: Env, account: { userId: string; providerId: string }): Promise<void> {
  if (account.providerId === "credential") return;
  const unproven = await env.DB.prepare('SELECT id FROM "user" WHERE id = ? AND "emailVerified" = 0')
    .bind(account.userId)
    .first();
  if (!unproven) return;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM "account" WHERE "userId" = ?').bind(account.userId),
    env.DB.prepare('DELETE FROM "session" WHERE "userId" = ?').bind(account.userId),
  ]);
}

export type Auth = ReturnType<typeof createAuth>;
