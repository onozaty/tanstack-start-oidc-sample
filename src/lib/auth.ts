import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { genericOAuth } from "better-auth/plugins";
import { tanstackStartCookies } from "better-auth/tanstack-start";
import { db } from "#/db";
import * as schema from "#/db/schema";

function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: "pg", schema, usePlural: true }),
  plugins: [
    genericOAuth({
      config: [
        {
          providerId: "dex",
          clientId: requireEnv("OIDC_CLIENT_ID"),
          clientSecret: requireEnv("OIDC_CLIENT_SECRET"),
          discoveryUrl: `${requireEnv("OIDC_ISSUER")}/.well-known/openid-configuration`,
          scopes: ["openid", "email", "profile"],
        },
      ],
    }),
    tanstackStartCookies(),
  ],
});
