import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { and, eq, like, ne, or, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { accounts, sessions, users, verifications } from "@/lib/db/schema";
import { auth } from "@/lib/auth";
import { sendEmailChangeCode, sendEmailChangedNotice } from "@/lib/email/templates";

/**
 * Changing the sign-in email (Account settings):
 *   1. the new address and their password -> a 6-digit code goes to the NEW address
 *   2. the code -> the email changes, other devices are signed out, the OLD address is told
 * Nothing changes until the code is entered, so a typo can't lock anyone out.
 * One row per user in `verifications`, kept for an hour so the limits below hold across new codes.
 */
export const EMAIL_CODE_MINUTES = 15;
const MAX_REQUESTS_PER_HOUR = 8;   // includes wrong passwords
const MAX_TRIES_PER_CODE = 5;
const GOOGLE_FRESH_MINUTES = 15;   // accounts with no password: must have signed in this recently

type Pending = { requests: number; email?: string; codeHash?: string; codeExpiresAt?: number; tries?: number };
type Result<T = object> = ({ ok: true } & T) | { ok: false; status: number; error: string };

const key = (userId: string) => `email_change:${userId}`;
const fail = (status: number, error: string) => ({ ok: false as const, status, error });
const hashCode = (userId: string, email: string, code: string) =>
  createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(`${userId}:${email}:${code}`).digest("hex");

async function emailTaken(email: string, userId: string) {
  const [other] = await db.select({ id: users.id }).from(users)
    .where(and(eq(sql`lower(${users.email})`, email), ne(users.id, userId))).limit(1);
  return !!other;
}

/** The account's password hash, or null if it only signs in with Google */
export async function passwordHashOf(userId: string) {
  const [row] = await db.select({ password: accounts.password }).from(accounts)
    .where(and(eq(accounts.userId, userId), eq(accounts.providerId, "credential"))).limit(1);
  return row?.password ?? null;
}

/** Step 1. `email` is already trimmed and lowercased. */
export async function requestEmailChange(p: {
  userId: string; email: string; password?: string; signedInAt: Date;
}): Promise<Result> {
  const [user] = await db.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, p.userId)).limit(1);
  if (!user) return fail(404, "Account not found.");
  if (user.email.toLowerCase() === p.email) return fail(400, "That's already your email.");

  // Count the request first (wrong passwords count too). The user's row is locked so two at once can't skip the limit.
  const now = Date.now();
  const requests = await db.transaction(async (tx) => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, p.userId)).for("update");
    const [row] = await tx.select().from(verifications).where(eq(verifications.identifier, key(p.userId))).limit(1);
    if (!row || row.expiresAt.getTime() < now) {
      await tx.delete(verifications).where(eq(verifications.identifier, key(p.userId)));
      await tx.insert(verifications).values({
        identifier: key(p.userId), value: JSON.stringify({ requests: 1 } satisfies Pending), expiresAt: new Date(now + 60 * 60 * 1000),
      });
      return 1;
    }
    const pending = JSON.parse(row.value) as Pending;
    pending.requests += 1;
    await tx.update(verifications).set({ value: JSON.stringify(pending), updatedAt: new Date() }).where(eq(verifications.id, row.id));
    return pending.requests;
  });
  if (requests > MAX_REQUESTS_PER_HOUR) return fail(429, "Too many tries. Please wait an hour and try again.");

  // Make sure it's really them, not someone at a computer they left signed in
  const passwordHash = await passwordHashOf(p.userId);
  if (passwordHash) {
    const ctx = await auth.$context;
    if (!p.password || !(await ctx.password.verify({ hash: passwordHash, password: p.password }))) {
      return fail(400, "Your password is incorrect.");
    }
  } else if (now - p.signedInAt.getTime() > GOOGLE_FRESH_MINUTES * 60 * 1000) {
    return fail(403, "To protect your account, sign out, sign in again with Google, then change your email.");
  }

  if (await emailTaken(p.email, p.userId)) return fail(409, "Another account already uses that email.");

  const code = String(randomInt(100000, 1000000));
  const pending: Pending = {
    requests, email: p.email, codeHash: hashCode(p.userId, p.email, code),
    codeExpiresAt: now + EMAIL_CODE_MINUTES * 60 * 1000, tries: 0,
  };
  // The limit's hour may end before the code does: keep the row for as long as the code lasts
  await db.update(verifications)
    .set({
      value: JSON.stringify(pending),
      expiresAt: sql`greatest(${verifications.expiresAt}, ${new Date(pending.codeExpiresAt!).toISOString()}::timestamp)`,
      updatedAt: new Date(),
    })
    .where(eq(verifications.identifier, key(p.userId)));

  const sent = await sendEmailChangeCode({ to: p.email, name: user.name, code, minutes: EMAIL_CODE_MINUTES });
  if (!sent.success) return fail(502, "We couldn't send the code to that address. Check it and try again.");
  return { ok: true };
}

/** Step 2. `sessionToken` is this device, which stays signed in. */
export async function confirmEmailChange(p: { userId: string; code: string; sessionToken: string }): Promise<Result<{ email: string }>> {
  let result: Result<{ email: string; oldEmail: string; name: string }>;
  try {
    result = await db.transaction(async (tx) => {
      const [user] = await tx.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, p.userId)).for("update");
      const [row] = await tx.select().from(verifications).where(eq(verifications.identifier, key(p.userId))).limit(1);
      const pending = row ? (JSON.parse(row.value) as Pending) : null;
      if (!user || !row || !pending?.email || !pending.codeHash || (pending.codeExpiresAt ?? 0) < Date.now()) {
        return fail(400, "That code has expired. Please send a new one.");
      }
      if ((pending.tries ?? 0) >= MAX_TRIES_PER_CODE) return fail(429, "Too many wrong codes. Please send a new one.");

      const given = Buffer.from(hashCode(p.userId, pending.email, p.code), "hex");
      if (!timingSafeEqual(given, Buffer.from(pending.codeHash, "hex"))) {
        await tx.update(verifications)
          .set({ value: JSON.stringify({ ...pending, tries: (pending.tries ?? 0) + 1 }), updatedAt: new Date() })
          .where(eq(verifications.id, row.id));
        return fail(400, "That code isn't right. Check the email and try again.");
      }

      const [other] = await tx.select({ id: users.id }).from(users)
        .where(and(eq(sql`lower(${users.email})`, pending.email), ne(users.id, p.userId))).limit(1);
      if (other) return fail(409, "Another account already uses that email.");

      await tx.update(users).set({ email: pending.email, emailVerified: true, updatedAt: new Date() }).where(eq(users.id, p.userId));
      // Sign out other devices, and cancel password-reset links and codes sent to the old address
      await tx.delete(sessions).where(and(eq(sessions.userId, p.userId), ne(sessions.token, p.sessionToken)));
      await tx.delete(verifications).where(or(
        eq(verifications.identifier, key(p.userId)),
        eq(verifications.identifier, `2fa_code:${p.userId}`),
        and(like(verifications.identifier, "reset-password:%"), eq(verifications.value, p.userId)),
      ));
      return { ok: true as const, email: pending.email, oldEmail: user.email, name: user.name };
    });
  } catch (err: any) {
    // Someone signed up with that address at the same moment
    if (err?.code === "23505" || err?.cause?.code === "23505") return fail(409, "Another account already uses that email.");
    throw err;
  }
  if (!result.ok) return result;

  // Already changed: a notice that fails to send mustn't report the change as failed
  await sendEmailChangedNotice({ to: result.oldEmail, name: result.name, newEmail: result.email })
    .catch((err) => console.error("[email-change] notice to the old address failed", err));
  return { ok: true, email: result.email };
}
