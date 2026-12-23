"use server";

import { headers } from "next/headers";
import { checkBotId } from "botid/server";
import { newsletterEnabled } from "@/lib/email";
import { requestSubscription, type SignupResult } from "@/lib/signup";
import { isValidEmail, parseSource } from "@/lib/subscribers";

export type SubscribeState = SignupResult | null;

// If the check itself breaks, refuse: letting everyone through is what the
// attackers would want.
async function looksLikeBot(): Promise<boolean> {
  try {
    return (await checkBotId()).isBot;
  } catch (error) {
    console.error("BotID check failed", error);
    return true;
  }
}

export async function subscribeAction(
  _prev: SubscribeState,
  formData: FormData
): Promise<SubscribeState> {
  // Honeypot: bots fill the hidden field, humans never see it. Pretend success.
  if (String(formData.get("company") ?? "").trim()) {
    return { ok: true, message: "Thanks! Check your email (inbox or spam) to confirm." };
  }

  if (!newsletterEnabled()) {
    return { ok: false, message: "The newsletter isn't available right now." };
  }

  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  if (!isValidEmail(email)) {
    return { ok: false, message: "Please enter a valid email address." };
  }

  if (await looksLikeBot()) {
    return {
      ok: false,
      message: "Couldn't verify your browser. Please reload and try again.",
    };
  }

  // Vercel sets x-forwarded-for itself, so visitors can't spoof it.
  const forwarded = (await headers()).get("x-forwarded-for") ?? "";
  const ip = forwarded.split(",")[0].trim() || "unknown";
  const source = parseSource(String(formData.get("source") ?? ""));
  return requestSubscription({ email, ip, source });
}
