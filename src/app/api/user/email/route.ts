import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth/session";
import { confirmEmailChange, requestEmailChange } from "@/lib/email-change";

const requestSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address").max(254),
  password: z.string().max(128).optional(),
});
const confirmSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code") });

// POST /api/user/email — step 1: send a code to the new address
export async function POST(req: NextRequest) {
  const session = await requireAuth();
  try {
    const parsed = requestSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check the form" }, { status: 422 });
    const result = await requestEmailChange({
      userId: session.user.id as string,
      ...parsed.data,
      signedInAt: new Date(session.session.createdAt),
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[POST /api/user/email]", error);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}

// PATCH /api/user/email — step 2: the code from the new address; changes the email
export async function PATCH(req: NextRequest) {
  const session = await requireAuth();
  try {
    const parsed = confirmSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Enter the code" }, { status: 422 });
    const result = await confirmEmailChange({
      userId: session.user.id as string,
      code: parsed.data.code,
      sessionToken: session.session.token,
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });

    const res = NextResponse.json({ ok: true, email: result.email });
    // Drop the cached copy of the session (5 minutes) so the new email shows right away
    res.cookies.set("better-auth.session_data", "", { path: "/", maxAge: 0 });
    res.cookies.set("__Secure-better-auth.session_data", "", { path: "/", maxAge: 0, secure: true });
    return res;
  } catch (error) {
    console.error("[PATCH /api/user/email]", error);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
