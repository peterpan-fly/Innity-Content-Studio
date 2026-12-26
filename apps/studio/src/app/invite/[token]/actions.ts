"use server";
import { headers } from "next/headers";
import { AppError, isAppError } from "@ics/schemas";
import { server, userIdFrom } from "../../../server/index.ts";

export type Outcome = { ok: true } | { ok: false; message: string };
const answer = async (fn: () => Promise<void>): Promise<Outcome> => {
  try {
    await fn();
    return { ok: true };
  } catch (e) {
    if (isAppError(e)) return { ok: false, message: e.message };
    console.error("invite:", e);
    return { ok: false, message: "Something went wrong on our side. Try again." };
  }
};

export async function accept(token: string): Promise<Outcome> {
  return answer(async () => {
    const userId = await userIdFrom(await headers());
    if (!userId) throw new AppError("unauthenticated", "Sign in to continue.");
    await server().core.acceptInvitation(userId, token);
  });
}

/** The address always comes from the signed invitation, never from the form. */
export async function createAccount(token: string, name: unknown, password: unknown): Promise<Outcome> {
  return answer(async () => {
    if (typeof name !== "string" || !name.trim() || name.length > 100) throw new AppError("invalid", "Enter your name.");
    if (typeof password !== "string" || password.length < 12 || password.length > 128) throw new AppError("invalid", "Use a password of 12 to 128 characters.");
    const { auth, core } = server();
    const invite = await core.invitation(token);
    if (!invite) throw new AppError("not_found", "This invitation can't be used any more.");
    if (invite.hasAccount) throw new AppError("conflict", "You already have an account. Sign in to accept.");
    const ctx = await auth.$context;
    const user = await ctx.internalAdapter.createUser({ email: invite.email.toLowerCase(), name: name.trim(), emailVerified: true }, { method: "email-password" });
    await ctx.internalAdapter.linkAccount({ userId: user.id, accountId: user.id, providerId: "credential", password: await ctx.password.hash(password) });
    await core.acceptInvitation(user.id, token);
  });
}
