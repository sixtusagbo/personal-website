import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import mongoose from "mongoose";

// Always a throwaway local database, never whatever .env points at.
process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/sixtusagbo-blog-test";

import { NextRequest } from "next/server";
import { GET, POST } from "../src/app/api/newsletter/confirm/route";
import { connectDB } from "../src/lib/db";
import { RateLimit } from "../src/lib/models/RateLimit";
import { Subscriber } from "../src/lib/models/Subscriber";
import { clientKey } from "../src/lib/rate-limit";
import {
  CONFIRMATIONS_PER_DAY,
  requestSubscription,
  SIGNUPS_PER_INBOX_PER_DAY,
  SIGNUPS_PER_IP_PER_HOUR,
} from "../src/lib/signup";
import {
  confirmSubscriber,
  getSubscriberSources,
  isValidEmail,
  parseSource,
  unsubscribeByToken,
} from "../src/lib/subscribers";

let sent: { email: string; token: string }[] = [];
const send = async (email: string, token: string) => {
  sent.push({ email, token });
};
const failingSend = async () => {
  throw new Error("Resend is down");
};

const expireCooldown = () =>
  Subscriber.updateOne(
    {},
    { confirmationSentAt: new Date(Date.now() - 25 * 60 * 60 * 1000) }
  );
const statusOf = async (email: string) =>
  (await Subscriber.findOne({ email }))?.status;
const useUpDailyCap = () =>
  Promise.all(
    Array.from({ length: CONFIRMATIONS_PER_DAY }, (_, i) =>
      requestSubscription({ email: `cap${i}@example.com`, ip: `10.0.2.${i}` }, send)
    )
  );

beforeEach(async () => {
  sent = [];
  await connectDB();
  await Promise.all([Subscriber.init(), RateLimit.init()]);
  await Promise.all([Subscriber.deleteMany(), RateLimit.deleteMany()]);
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test("resubmitting one address emails it only once, even in parallel", async () => {
  const results = await Promise.all(
    Array.from({ length: 10 }, (_, i) =>
      requestSubscription({ email: "victim@example.com", ip: `10.0.0.${i}` }, send)
    )
  );
  assert.equal(sent.length, 1);
  assert.ok(results.some((r) => r.ok));
  assert.ok(await confirmSubscriber(sent[0].token));
});

test("an address can be emailed again only after the cooldown", async () => {
  await requestSubscription({ email: "a@example.com", ip: "10.0.0.1" }, send);
  await requestSubscription({ email: "a@example.com", ip: "10.0.0.1" }, send);
  assert.equal(sent.length, 1);
  await expireCooldown();
  await requestSubscription({ email: "a@example.com", ip: "10.0.0.1" }, send);
  assert.equal(sent.length, 2);
});

test("one IP is cut off after its hourly limit", async () => {
  const results = [];
  for (let i = 0; i <= SIGNUPS_PER_IP_PER_HOUR; i++) {
    results.push(await requestSubscription({ email: `u${i}@example.com`, ip: "10.0.0.1" }, send));
  }
  assert.equal(sent.length, SIGNUPS_PER_IP_PER_HOUR);
  assert.equal(results.at(-1)?.ok, false);
});

test("confirmations stop at the daily cap across many IPs", async () => {
  const results = await Promise.all(
    Array.from({ length: CONFIRMATIONS_PER_DAY + 10 }, (_, i) =>
      requestSubscription({ email: `u${i}@example.com`, ip: `10.0.1.${i}` }, send)
    )
  );
  assert.equal(sent.length, CONFIRMATIONS_PER_DAY);
  assert.equal(results.filter((r) => !r.ok).length, 10);
});

test("a failed send can be retried straight away", async () => {
  for (let i = 0; i < SIGNUPS_PER_INBOX_PER_DAY; i++) {
    const failed = await requestSubscription({ email: "a@example.com", ip: "10.0.0.1" }, failingSend);
    assert.equal(failed.ok, false);
  }
  await requestSubscription({ email: "a@example.com", ip: "10.0.0.1" }, send);
  assert.equal(sent.length, 1);
});

test("a confirmed subscriber is never emailed again", async () => {
  await requestSubscription({ email: "a@example.com", ip: "10.0.0.1" }, send);
  await confirmSubscriber(sent[0].token);
  await expireCooldown();
  await requestSubscription({ email: "a@example.com", ip: "10.0.0.1" }, send);
  assert.equal(sent.length, 1);
  assert.equal(await statusOf("a@example.com"), "confirmed");
});

test("display-name syntax can't disguise a repeated address", () => {
  for (const email of ["a<v@example.com>", '"a"@example.com', "a,b@example.com", "a\u200b@example.com"]) {
    assert.equal(isValidEmail(email), false, email);
  }
  assert.ok(isValidEmail("first.last+tag@mail.example.co.uk"));
});

for (const [name, variants] of Object.entries({
  "plus-address": ["v@x.com", "v+1@x.com", "v+2@x.com", "v+3@x.com", "v+4@x.com"],
  "Gmail dot": [
    "victim@gmail.com",
    "v.ictim@gmail.com",
    "vi.ctim@gmail.com",
    "vic.tim@googlemail.com",
    "v.i.c.tim+1@gmail.com",
  ],
})) {
  test(`${name} variants share one inbox limit`, async () => {
    for (const [i, email] of variants.entries()) {
      await requestSubscription({ email, ip: `10.0.0.${i}` }, send);
    }
    assert.equal(sent.length, SIGNUPS_PER_INBOX_PER_DAY);
  });
}

test("confirming while a resend fails keeps the subscriber confirmed", async () => {
  await requestSubscription({ email: "a@example.com", ip: "10.0.0.1" }, send);
  await expireCooldown();
  await requestSubscription({ email: "a@example.com", ip: "10.0.0.1" }, async (_, token) => {
    await confirmSubscriber(token);
    throw new Error("Resend is down");
  });
  assert.equal(await statusOf("a@example.com"), "confirmed");
});

test("hitting the daily cap leaves earlier links and unsubscribes intact", async () => {
  await Subscriber.create([
    { email: "old@example.com", token: "old-link", status: "pending" },
    { email: "gone@example.com", token: "gone", status: "unsubscribed" },
  ]);
  await useUpDailyCap();
  await requestSubscription({ email: "old@example.com", ip: "10.0.0.1" }, send);
  await requestSubscription({ email: "gone@example.com", ip: "10.0.0.2" }, send);
  assert.equal(sent.length, CONFIRMATIONS_PER_DAY);
  assert.equal(await statusOf("gone@example.com"), "unsubscribed");
  assert.equal(
    (await Subscriber.findOne({ email: "old@example.com" }))?.confirmationSentAt,
    null
  );
  assert.ok(await confirmSubscriber("old-link"));
});

test("failed sends don't use up the daily cap", async () => {
  for (let i = 0; i < CONFIRMATIONS_PER_DAY; i++) {
    await requestSubscription({ email: `f${i}@example.com`, ip: `10.0.1.${i}` }, failingSend);
  }
  await requestSubscription({ email: "a@example.com", ip: "10.0.0.1" }, send);
  assert.equal(sent.length, 1);
});

test("someone who unsubscribed can resubscribe the same day", async () => {
  await requestSubscription({ email: "a@example.com", ip: "10.0.0.1" }, send);
  await confirmSubscriber(sent[0].token);
  await unsubscribeByToken(sent[0].token);
  await requestSubscription({ email: "a@example.com", ip: "10.0.0.1" }, send);
  assert.equal(sent.length, 2);
  assert.ok(await confirmSubscriber(sent[1].token));
});

test("opening the confirm link changes nothing, pressing the button does", async () => {
  await requestSubscription({ email: "a@example.com", ip: "10.0.0.1" }, send);
  const { token } = sent[0];
  const url = "http://localhost/api/newsletter/confirm";
  await GET(new NextRequest(`${url}?token=${token}`));
  assert.equal(await statusOf("a@example.com"), "pending");

  const empty = await POST(new NextRequest(url, { method: "POST" }));
  assert.match(empty.headers.get("location") ?? "", /status=invalid/);

  const body = new URLSearchParams({ token });
  await POST(new NextRequest(url, { method: "POST", body }));
  assert.equal(await statusOf("a@example.com"), "confirmed");
});

test("IPv6 addresses in one /64 count as one client", () => {
  assert.equal(clientKey("2001:db8:0:1::5"), clientKey("2001:db8::1:aa:bb:cc:dd"));
  assert.notEqual(clientKey("2001:db8:0:1::5"), clientKey("2001:db8:0:2::5"));
  assert.equal(clientKey("::1"), "0:0:0:0");
  assert.equal(clientKey("203.0.113.9"), "203.0.113.9");
});

test("confirmed signups are counted by the page they came from", async () => {
  const pages = ["/blog/a-post", "/blog", "/blog/a-post", null, "/blog/a-post"];
  for (const [i, source] of pages.entries()) {
    await requestSubscription(
      { email: `s${i}@example.com`, ip: `10.0.0.${i}`, source },
      send
    );
  }
  // The last one never confirms, so it must not count.
  for (const { token } of sent.slice(0, -1)) await confirmSubscriber(token);
  assert.deepEqual(await getSubscriberSources(), [
    { source: "/blog/a-post", count: 2 },
    { source: "/blog", count: 1 },
  ]);
});

test("only blog paths are accepted as a source", () => {
  assert.equal(parseSource("/blog"), "/blog");
  assert.equal(parseSource("/blog/my-post-2"), "/blog/my-post-2");
  for (const bad of ["", "/admin", "//evil.com", "/blog/a/b", "/blog/<b>", "javascript:x"]) {
    assert.equal(parseSource(bad), null, bad);
  }
});
