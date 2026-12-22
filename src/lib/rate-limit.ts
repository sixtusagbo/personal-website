import { isIPv6 } from "node:net";
import { connectDB } from "./db";
import { RateLimit } from "./models/RateLimit";
import { isDuplicateKeyError } from "./utils";

function currentWindow(windowMs: number): number {
  return Math.floor(Date.now() / windowMs);
}

// Counts one hit against a fixed window and reports whether it is still within
// the limit. The increment is atomic, so parallel requests can't slip past.
export async function withinLimit(
  key: string,
  limit: number,
  windowMs: number
): Promise<boolean> {
  await connectDB();
  const window = currentWindow(windowMs);
  const hit = () =>
    RateLimit.findOneAndUpdate(
      { _id: `${key}:${window}` },
      {
        $inc: { count: 1 },
        $setOnInsert: { expiresAt: new Date((window + 1) * windowMs) },
      },
      { upsert: true, returnDocument: "after" }
    ).lean();

  // Two first hits can race to insert the counter; the loser just retries.
  const doc = await hit().catch((error) => {
    if (isDuplicateKeyError(error)) return hit();
    throw error;
  });
  return (doc?.count ?? 1) <= limit;
}

// Take back a hit that turned out not to count, such as an email that failed.
export async function refundHit(key: string, windowMs: number): Promise<void> {
  await connectDB();
  await RateLimit.updateOne(
    { _id: `${key}:${currentWindow(windowMs)}` },
    { $inc: { count: -1 } }
  );
}

// One IPv6 customer usually controls a whole /64, so count that as one client.
export function clientKey(ip: string): string {
  if (!isIPv6(ip) || ip.includes(".")) return ip;
  const [head, tail] = ip.split("::");
  const groups = head ? head.split(":") : [];
  if (tail !== undefined) {
    const end = tail ? tail.split(":") : [];
    while (groups.length + end.length < 8) groups.push("0");
    groups.push(...end);
  }
  return groups
    .slice(0, 4)
    .map((group) => parseInt(group, 16).toString(16))
    .join(":");
}
