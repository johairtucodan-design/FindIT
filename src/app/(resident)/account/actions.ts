"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";

export async function saveProfile(form: FormData): Promise<{ error?: string; success?: string }> {
  const { client, user } = await requireUser();
  const full_name = String(form.get("full_name") ?? "").trim();
  const phone = String(form.get("phone") ?? "").trim();
  if (!full_name || full_name.length > 150) return { error: "Enter your name (up to 150 characters)." };
  if (phone && !/^\+?[\d\s()-]{7,40}$/.test(phone)) return { error: "Enter a valid phone number, or leave it blank." };
  const { error } = await client.from("profiles").update({ full_name, phone: phone || null }).eq("id", user.id);
  if (error) return { error: "Your profile could not be saved. Please try again." };
  revalidatePath("/account");
  return { success: "Profile saved." };
}

export async function changePassword(form: FormData): Promise<{ error?: string; success?: string }> {
  const { client, user } = await requireUser();
  const current = String(form.get("current") ?? "");
  const password = String(form.get("password") ?? "");
  if (password.length < 8) return { error: "Use a new password of at least 8 characters." };
  if (password !== form.get("confirm")) return { error: "The new passwords do not match." };
  // Check the current password so an unattended signed-in device cannot take over the account.
  const { error: wrong } = await client.auth.signInWithPassword({ email: user.email ?? "", password: current });
  if (wrong) return { error: "Your current password is not correct." };
  const { error } = await client.auth.updateUser({ password });
  if (error) return { error: error.code === "same_password" ? "Choose a password different from the current one." : "Your password could not be changed. Please try again." };
  return { success: "Password changed." };
}
