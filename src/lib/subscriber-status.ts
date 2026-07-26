// Subscriber status vocabulary, kept free of server-only imports so both the
// Mongoose schema and client components can use it.

export const SUBSCRIBER_STATUSES = [
  "confirmed",
  "pending",
  "unsubscribed",
] as const;

export type SubscriberStatus = (typeof SUBSCRIBER_STATUSES)[number];

export const SUBSCRIBER_STATUS_LABELS: Record<SubscriberStatus, string> = {
  confirmed: "Confirmed",
  pending: "Pending",
  unsubscribed: "Unsubscribed",
};

export const SUBSCRIBER_STATUS_PILL: Record<SubscriberStatus, string> = {
  confirmed: "bg-emerald-500/15 text-emerald-400",
  pending: "bg-amber-500/15 text-amber-400",
  unsubscribed: "bg-neutral-700/40 text-neutral-400",
};

export function parseSubscriberStatus(
  value: string | undefined
): SubscriberStatus | undefined {
  return SUBSCRIBER_STATUSES.find((status) => status === value);
}
