import { randomBytes } from "node:crypto";
import type { QueryFilter } from "mongoose";
import { connectDB } from "./db";
import { Subscriber, type SubscriberDoc } from "./models/Subscriber";
import type { SubscriberStatus } from "./subscriber-status";
import { escapeRegExp, isDuplicateKeyError } from "./utils";

// Plain ASCII addresses only. "Name <address>" syntax and lookalike characters
// would let one inbox pose as many different addresses.
const EMAIL_RE = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

export function isValidEmail(email: string): boolean {
  return email.length <= 254 && EMAIL_RE.test(email);
}

// The form reports its own page, so anything that isn't a blog path is dropped.
export function parseSource(value: string): string | null {
  return /^\/blog(\/[a-z0-9-]{1,200})?$/.test(value) ? value : null;
}

function newToken(): string {
  return randomBytes(32).toString("hex");
}

// How long an address is left alone after a confirmation email, so the form
// can't be used to flood someone's inbox.
const CONFIRMATION_COOLDOWN_MS = 24 * 60 * 60 * 1000;

export type SubscribeResult =
  | {
      ok: true;
      status: "pending";
      token: string;
      previousStatus: SubscriberStatus;
    }
  | { ok: true; status: "confirmed" }
  | { ok: true; status: "already-sent" }
  | { ok: false; error: string };

// Create a pending subscriber, or revive a pending/unsubscribed one. The token
// is kept, so links in earlier emails stay valid. "pending" means the caller
// should send the confirmation email; claiming that right is atomic, so
// parallel submits send it only once.
export async function subscribe(
  rawEmail: string,
  source: string | null = null
): Promise<SubscribeResult> {
  const email = rawEmail.trim().toLowerCase();
  if (!isValidEmail(email)) {
    return { ok: false, error: "Please enter a valid email address." };
  }

  await connectDB();
  const existing = await Subscriber.findOne({ email });
  if (existing?.status === "confirmed") return { ok: true, status: "confirmed" };

  const token = existing?.token ?? newToken();
  const previousStatus = (existing?.status ?? "pending") as SubscriberStatus;
  const now = new Date();
  const pending = {
    status: "pending" as const,
    source,
    confirmedAt: null,
    confirmationSentAt: now,
  };

  if (existing) {
    const cutoff = new Date(now.getTime() - CONFIRMATION_COOLDOWN_MS);
    const claimed = await Subscriber.updateOne(
      {
        _id: existing._id,
        status: { $ne: "confirmed" },
        $or: [
          { confirmationSentAt: null },
          { confirmationSentAt: { $lte: cutoff } },
        ],
      },
      { $set: pending }
    );
    if (claimed.modifiedCount === 0) return { ok: true, status: "already-sent" };
  } else {
    try {
      await Subscriber.create({ email, token, ...pending });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        return { ok: true, status: "already-sent" };
      }
      throw error;
    }
  }
  return { ok: true, status: "pending", token, previousStatus };
}

// Give back a claim from subscribe() when no email went out, so the person can
// try again without waiting for the cooldown.
export async function releaseConfirmation(
  token: string,
  previousStatus: SubscriberStatus
): Promise<void> {
  await connectDB();
  await Subscriber.updateOne(
    { token, status: "pending" },
    { $set: { status: previousStatus, confirmationSentAt: null } }
  );
}

export async function confirmSubscriber(token: string): Promise<boolean> {
  if (!token) return false;
  await connectDB();
  const doc = await Subscriber.findOneAndUpdate(
    { token, status: { $ne: "unsubscribed" } },
    { $set: { status: "confirmed", confirmedAt: new Date() } }
  );
  return Boolean(doc);
}

export async function unsubscribeByToken(token: string): Promise<boolean> {
  if (!token) return false;
  await connectDB();
  const doc = await Subscriber.findOneAndUpdate(
    { token },
    // Clearing the cooldown lets someone who changes their mind resubscribe.
    { $set: { status: "unsubscribed", confirmationSentAt: null } }
  );
  return Boolean(doc);
}

export async function getConfirmedSubscribers(): Promise<
  { email: string; token: string }[]
> {
  await connectDB();
  const docs = await Subscriber.find({ status: "confirmed" })
    .select("email token")
    .lean<{ email: string; token: string }[]>();
  return docs.map((d) => ({ email: d.email, token: d.token }));
}

// Counts per status, optionally narrowed to a search term so the admin filter
// tabs stay truthful while searching.
export async function getSubscriberStats(
  query: SubscriberListQuery = {}
): Promise<SubscriberCounts> {
  await connectDB();
  const rows = await Subscriber.aggregate<{ _id: string; count: number }>([
    { $match: buildFilter({ q: query.q }) },
    { $group: { _id: "$status", count: { $sum: 1 } } },
  ]);
  const counts: SubscriberCounts = {
    total: 0,
    confirmed: 0,
    pending: 0,
    unsubscribed: 0,
  };
  for (const { _id, count } of rows) {
    counts.total += count;
    if (_id in counts) counts[_id as SubscriberStatus] = count;
  }
  return counts;
}

// Admin queries

export type SourceCount = { source: string; count: number };

// Which pages confirmed subscribers signed up from, best first. Signups from
// before the source was recorded are left out.
export async function getSubscriberSources(limit = 10): Promise<SourceCount[]> {
  await connectDB();
  return Subscriber.aggregate<SourceCount>([
    { $match: { status: "confirmed", source: { $type: "string" } } },
    { $group: { _id: "$source", count: { $sum: 1 } } },
    { $sort: { count: -1, _id: 1 } },
    { $limit: limit },
    { $project: { _id: 0, source: "$_id", count: 1 } },
  ]);
}

export type SubscriberCounts = { total: number } & Record<
  SubscriberStatus,
  number
>;

export type AdminSubscriber = {
  id: string;
  email: string;
  status: SubscriberStatus;
  source: string | null;
  createdAt: string;
  confirmedAt: string | null;
};

export type SubscriberListQuery = {
  q?: string;
  status?: SubscriberStatus;
  page?: number;
  perPage?: number;
};

export type SubscriberListResult = {
  subscribers: AdminSubscriber[];
  total: number;
  page: number;
  perPage: number;
  totalPages: number;
};

const DEFAULT_PER_PAGE = 25;

type LeanSubscriber = SubscriberDoc & { _id: unknown; createdAt: Date };

function serialize(doc: LeanSubscriber): AdminSubscriber {
  return {
    id: String(doc._id),
    email: doc.email,
    status: doc.status as SubscriberStatus,
    source: doc.source ?? null,
    createdAt: doc.createdAt?.toISOString() ?? "",
    confirmedAt: doc.confirmedAt ? doc.confirmedAt.toISOString() : null,
  };
}

function buildFilter({
  q,
  status,
}: SubscriberListQuery): QueryFilter<SubscriberDoc> {
  const filter: QueryFilter<SubscriberDoc> = {};
  if (status) filter.status = status;
  if (q?.trim()) filter.email = new RegExp(escapeRegExp(q.trim()), "i");
  return filter;
}

// Newest first, without the token: it is a secret that grants unsubscribe and
// confirm rights, so it never leaves the server for a listing.
function findSubscribers(filter: QueryFilter<SubscriberDoc>) {
  return Subscriber.find(filter).sort({ createdAt: -1 }).select("-token");
}

export async function adminListSubscribers(
  query: SubscriberListQuery = {}
): Promise<SubscriberListResult> {
  await connectDB();

  const perPage = query.perPage ?? DEFAULT_PER_PAGE;
  const filter = buildFilter(query);

  const total = await Subscriber.countDocuments(filter);
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const page = Math.min(Math.max(1, query.page ?? 1), totalPages);

  const docs = await findSubscribers(filter)
    .skip((page - 1) * perPage)
    .limit(perPage)
    .lean<LeanSubscriber[]>();

  return { subscribers: docs.map(serialize), total, page, perPage, totalPages };
}

// Every subscriber matching the filter, unpaginated (used by the CSV export).
export async function adminExportSubscribers(
  query: SubscriberListQuery = {}
): Promise<AdminSubscriber[]> {
  await connectDB();
  const docs = await findSubscribers(buildFilter(query)).lean<
    LeanSubscriber[]
  >();
  return docs.map(serialize);
}

export async function getSubscriberById(
  id: string
): Promise<(AdminSubscriber & { token: string }) | null> {
  await connectDB();
  const doc = await Subscriber.findById(id).lean<LeanSubscriber>();
  return doc ? { ...serialize(doc), token: doc.token } : null;
}

export async function deleteSubscriber(id: string): Promise<boolean> {
  await connectDB();
  return Boolean(await Subscriber.findByIdAndDelete(id));
}
