import { randomBytes } from "node:crypto";
import type { QueryFilter } from "mongoose";
import { connectDB } from "./db";
import { Subscriber, type SubscriberDoc } from "./models/Subscriber";
import type { SubscriberStatus } from "./subscriber-status";
import { escapeRegExp } from "./utils";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email: string): boolean {
  return EMAIL_RE.test(email);
}

function newToken(): string {
  return randomBytes(32).toString("hex");
}

export type SubscribeResult =
  | { ok: true; status: "pending" | "confirmed"; token: string }
  | { ok: false; error: string };

// Create a new pending subscriber, or revive a previously unsubscribed/pending
// one with a fresh token. An already-confirmed address is left untouched.
export async function subscribe(rawEmail: string): Promise<SubscribeResult> {
  const email = rawEmail.trim().toLowerCase();
  if (!isValidEmail(email)) {
    return { ok: false, error: "Please enter a valid email address." };
  }

  await connectDB();
  const existing = await Subscriber.findOne({ email });

  if (existing?.status === "confirmed") {
    return { ok: true, status: "confirmed", token: existing.token };
  }

  const token = newToken();
  if (existing) {
    existing.status = "pending";
    existing.token = token;
    existing.confirmedAt = null;
    await existing.save();
  } else {
    await Subscriber.create({ email, token, status: "pending" });
  }
  return { ok: true, status: "pending", token };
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
    { $set: { status: "unsubscribed" } }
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

export type SubscriberCounts = { total: number } & Record<
  SubscriberStatus,
  number
>;

export type AdminSubscriber = {
  id: string;
  email: string;
  status: SubscriberStatus;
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
