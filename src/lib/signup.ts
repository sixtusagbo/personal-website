import { sendConfirmationEmail } from "./newsletter";
import { clientKey, refundHit, withinLimit } from "./rate-limit";
import { releaseConfirmation, subscribe } from "./subscribers";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
export const SIGNUPS_PER_IP_PER_HOUR = 5;
// Resend's free plan allows 100 emails a day. Capping confirmations keeps the
// rest free for actual newsletters if the form is ever flooded again.
export const CONFIRMATIONS_PER_DAY = 30;

export const SIGNUPS_PER_INBOX_PER_DAY = 3;

// Different spellings can reach one inbox: name+anything@ is name@, and Gmail
// also ignores dots. They all share a limit.
function inboxOf(email: string): string {
  const [name, domain] = email.toLowerCase().split("@");
  const base = name.split("+")[0];
  return domain === "gmail.com" || domain === "googlemail.com"
    ? `${base.replaceAll(".", "")}@gmail.com`
    : `${base}@${domain}`;
}

export type SignupResult = { ok: boolean; message: string };

const TOO_MANY: SignupResult = {
  ok: false,
  message: "Too many attempts. Please try again later.",
};

const CHECK_INBOX: SignupResult = {
  ok: true,
  message: "Almost there! Check your email (inbox or spam) to confirm your subscription.",
};

export async function requestSubscription(
  { email, ip, source }: { email: string; ip: string; source?: string | null },
  send: typeof sendConfirmationEmail = sendConfirmationEmail
): Promise<SignupResult> {
  const ipKey = `signup-ip:${clientKey(ip)}`;
  if (!(await withinLimit(ipKey, SIGNUPS_PER_IP_PER_HOUR, HOUR))) {
    return TOO_MANY;
  }

  const inboxKey = `signup-inbox:${inboxOf(email)}`;
  if (!(await withinLimit(inboxKey, SIGNUPS_PER_INBOX_PER_DAY, DAY))) {
    return TOO_MANY;
  }

  const result = await subscribe(email, source);
  if (!result.ok) return { ok: false, message: result.error };
  if (result.status === "confirmed") {
    return { ok: true, message: "You're already subscribed. Thanks!" };
  }
  if (result.status === "already-sent") return CHECK_INBOX;

  if (!(await withinLimit("confirmations", CONFIRMATIONS_PER_DAY, DAY))) {
    await releaseConfirmation(result.token, result.previousStatus);
    return {
      ok: false,
      message: "Signups are busy right now. Please try again tomorrow.",
    };
  }

  try {
    await send(email, result.token);
  } catch {
    await Promise.all([
      releaseConfirmation(result.token, result.previousStatus),
      refundHit("confirmations", DAY),
      refundHit(inboxKey, DAY),
    ]);
    return {
      ok: false,
      message: "Couldn't send the confirmation email. Please try again.",
    };
  }
  return CHECK_INBOX;
}
