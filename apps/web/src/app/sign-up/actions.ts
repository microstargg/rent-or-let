"use server";

import { auth } from "@/lib/auth/server";
import { redirect } from "next/navigation";
import { safeNextPath } from "@/lib/auth/redirect";

export async function signUpWithEmail(
  _prev: { error: string } | null,
  formData: FormData
) {
  const { error } = await auth.signUp.email({
    name: formData.get("name") as string,
    email: formData.get("email") as string,
    password: formData.get("password") as string,
  });

  if (error) return { error: error.message || "Failed to create account" };

  const next = safeNextPath(String(formData.get("next") ?? ""));
  redirect(next ? `/login?registered=1&next=${encodeURIComponent(next)}` : "/login?registered=1");
}
