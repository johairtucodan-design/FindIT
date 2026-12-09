"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { codespacesHost } from "@/lib/codespaces.mjs";
import { canOpenPortal, portals, type Portal } from "@/lib/staff";
import { afterAuthReportPath } from "@/lib/station-selection";

export async function resolveLoginEmail(login: string) {
  const aliases: Record<string, string | undefined> = {
    findituser: process.env.FINDIT_DEMO_USER_EMAIL,
    finditstaff: process.env.FINDIT_DEMO_STAFF_EMAIL,
    finditadmin: process.env.FINDIT_DEMO_ADMIN_EMAIL,
  };
  const value = login.trim().toLowerCase();
  return Object.hasOwn(aliases, value) ? aliases[value] ?? "" : value;
}

export async function authenticate(form: FormData) {
  const login = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const mode = form.get("mode");
  const register = mode === "register";
  const portal = mode === "station" || mode === "admin" ? mode : null;
  const nextPath = portal ? null : afterAuthReportPath(form.get("next"));
  const email = register ? login : await resolveLoginEmail(login);
  const fullName = String(form.get("full_name") ?? "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password) return { error: register ? "Enter a valid email and password." : "Enter a valid email or demo username and password." };
  if (register && (!fullName || fullName.length > 150 || password.length < 8)) return { error: "Enter your name (up to 150 characters) and a password of at least 8 characters." };
  const client = await createClient();
  let userId: string | undefined;
  if (register) {
    const host = codespacesHost(process.env);
    const origin = host ? `https://${host}` : (await headers()).get("origin");
    const { data, error } = await client.auth.signUp({ email, password, options: {
      data: { full_name: fullName },
      ...(origin ? { emailRedirectTo: (() => { const url = new URL("/auth/callback", origin); if (nextPath) url.searchParams.set("next", nextPath); return url.toString(); })() } : {}),
    } });
    if (error) return { error: error.code === "over_email_send_rate_limit" ? "Too many confirmation emails. Please wait before trying again." : "Registration failed. Check your details, or try signing in if you already have an account." };
    if (!data.session) return { success: "Check your email to confirm your account, then sign in. If you already registered, use Sign in." };
    userId = data.user?.id;
  } else {
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) return { error: error.code === "email_not_confirmed" ? "Confirm your email before signing in." : "Sign in failed. Check your email and password and try again." };
    userId = data.user.id;
  }
  if (portal) {
    const {data:profile,error:profileError}=userId?await client.from("profiles").select("role").eq("id",userId).single():{data:null,error:null};
    if (!canOpenPortal(portal, profile?.role)) {
      await client.auth.signOut({scope:"local"});
      return {error:!userId || profileError ? "Workspace access couldn’t be checked. Try signing in again." : portal === "admin" ? "This account does not have administrator access." : "This account does not have station officer access."};
    }
  }
  redirect(portal ? portals[portal].home : nextPath ?? "/my");
}

export async function requestPasswordLink(login: string) {
  const email = await resolveLoginEmail(login);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email or demo username." };
  const client = await createClient();
  const host = codespacesHost(process.env);
  const origin = host ? `https://${host}` : (await headers()).get("origin");
  const redirectTo = origin ? `${origin}/auth/callback?next=${encodeURIComponent("/auth/setup")}` : undefined;
  const { error } = await client.auth.resetPasswordForEmail(email, redirectTo ? { redirectTo } : undefined);
  if (error?.code === "over_email_send_rate_limit") return { error: "Supabase has reached its email limit. Please wait and try again later." };
  if (error) return { error: "Could not request a password link. Please try again later." };
  return { success: "If this account exists, a password link is on its way. Check the inbox and spam folder." };
}

async function endSession(destination: string) {
  const client = await createClient();
  const { error } = await client.auth.signOut();
  if (error) redirect(`${destination}?error=signout`);
  redirect(destination);
}

export async function signOut() { await endSession("/auth"); }
export async function signOutOfPortal(portal: Portal) { await endSession(portals[portal === "admin" ? "admin" : "station"].login); }
