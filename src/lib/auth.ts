import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { renderActionEmail, sendProjectEmail } from "@/lib/email";

if (!db) throw new Error("DATABASE_URL is required to use authentication.");

function resolveAuthBaseURL() {
  const configured = process.env.BETTER_AUTH_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined);
  if (!configured) return undefined;
  try {
    const url = new URL(configured);
    if (process.env.NODE_ENV === "production") url.protocol = "https:";
    return url.origin;
  } catch {
    return configured;
  }
}

export const auth = betterAuth({
  appName: "PolyDict",
  baseURL: resolveAuthBaseURL(),
  secret: process.env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, { provider: "pg", schema: {
    user: schema.user, session: schema.session, account: schema.account, verification: schema.verification,
  } }),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    sendResetPassword: async ({ user, url }) => {
      const result = await sendProjectEmail({
        to: user.email,
        subject: "Reset your PolyDict password",
        text: `Hello ${user.name},\n\nReset your PolyDict password using this link:\n${url}\n\nIf you did not request a reset, ignore this email.`,
        html: renderActionEmail({ heading: "Reset your password", name: user.name, message: "use this secure link to choose a new PolyDict password.", button: "Reset password", url, note: "If you did not request a password reset, you can safely ignore this email." }),
      });
      if (!result.sent) throw new Error("Password reset email delivery is not configured. Add RESEND_API_KEY and EMAIL_FROM.");
      console.info("PolyDict password reset email accepted by Resend", result.id);
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      const result = await sendProjectEmail({
        to: user.email,
        subject: "Verify your PolyDict email",
        text: `Hello ${user.name},\n\nVerify your email address to activate your PolyDict account by opening this link:\n${url}\n\nIf you did not create this account, ignore this email.`,
        html: renderActionEmail({ heading: "Verify your email", name: user.name, message: "confirm your email address to activate your PolyDict account.", button: "Verify email address", url, note: "If you did not create a PolyDict account, you can safely ignore this email." }),
      });
      if (!result.sent) throw new Error("Email verification is not configured. Add RESEND_API_KEY and EMAIL_FROM.");
      console.info("PolyDict verification email accepted by Resend", result.id);
    },
  },
  socialProviders: process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET ? {
    google: { clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET },
  } : {},
  trustedOrigins: process.env.BETTER_AUTH_TRUSTED_ORIGINS?.split(",").map((value) => value.trim()).filter(Boolean),
  advanced: { useSecureCookies: process.env.NODE_ENV === "production" },
});
