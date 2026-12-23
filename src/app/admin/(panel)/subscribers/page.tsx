import type { Metadata } from "next";
import Link from "next/link";
import {
  adminListSubscribers,
  getSubscriberSources,
  getSubscriberStats,
} from "@/lib/subscribers";
import {
  SUBSCRIBER_STATUS_LABELS,
  SUBSCRIBER_STATUS_PILL,
  parseSubscriberStatus,
} from "@/lib/subscriber-status";
import { firstParam, formatDate, parsePage, type SearchParams } from "@/lib/utils";
import Pagination from "@/components/Pagination";
import SubscriberFilters from "@/components/admin/SubscriberFilters";
import SubscriberRowActions from "@/components/admin/SubscriberRowActions";

export const metadata: Metadata = { title: "Subscribers" };

function SourceLink({ source }: { source: string }) {
  return (
    <Link href={source} className="hover:text-white transition-colors">
      {source === "/blog" ? "Blog page" : source.replace("/blog/", "")}
    </Link>
  );
}

export default async function AdminSubscribersPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const params = await searchParams;
  const q = firstParam(params.q);
  const status = parseSubscriberStatus(firstParam(params.status));
  const page = parsePage(params.page);

  const [result, counts, sources] = await Promise.all([
    adminListSubscribers({ q, status, page }),
    getSubscriberStats({ q }),
    getSubscriberSources(),
  ]);
  // The heading always reports the whole list, the tabs report the search.
  const totals = q ? await getSubscriberStats() : counts;

  const isFiltered = Boolean(q || status);

  return (
    <div className="space-y-8 max-w-5xl">
      <div className="space-y-1">
        <h1 className="text-3xl font-bold">Subscribers</h1>
        <p className="text-neutral-400 text-sm">
          {totals.confirmed} confirmed
          {totals.pending > 0 && `, ${totals.pending} awaiting confirmation`}
        </p>
      </div>

      {sources.length > 0 && (
        <section className="bg-neutral-900 border border-neutral-800 rounded-3xl p-5 space-y-3">
          <h2 className="font-medium">Where confirmed subscribers signed up</h2>
          <ul className="space-y-2 text-sm text-neutral-400">
            {sources.map(({ source, count }) => (
              <li key={source} className="flex justify-between gap-4">
                <span className="min-w-0 truncate">
                  <SourceLink source={source} />
                </span>
                <span className="font-medium text-white">{count}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <SubscriberFilters counts={counts} />

      {result.subscribers.length === 0 ? (
        <div className="bg-neutral-900 border border-neutral-800 rounded-3xl p-10 text-center">
          <p className="text-neutral-400">
            {isFiltered
              ? "No subscribers match this filter."
              : "No one has subscribed yet."}
          </p>
        </div>
      ) : (
        <>
          <div className="bg-neutral-900 border border-neutral-800 rounded-3xl divide-y divide-neutral-800">
            {result.subscribers.map((subscriber) => (
              <div
                key={subscriber.id}
                className="flex flex-col sm:flex-row sm:items-center gap-4 p-5">
                <div className="flex-1 min-w-0 space-y-1">
                  <p className="font-medium truncate">{subscriber.email}</p>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-neutral-500">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
                        SUBSCRIBER_STATUS_PILL[subscriber.status]
                      }`}>
                      {SUBSCRIBER_STATUS_LABELS[subscriber.status]}
                    </span>
                    <span>Joined {formatDate(subscriber.createdAt)}</span>
                    {subscriber.confirmedAt && (
                      <span>
                        Confirmed {formatDate(subscriber.confirmedAt)}
                      </span>
                    )}
                    {subscriber.source && (
                      <span className="min-w-0 truncate">
                        From <SourceLink source={subscriber.source} />
                      </span>
                    )}
                  </div>
                </div>
                <SubscriberRowActions
                  subscriber={{
                    id: subscriber.id,
                    email: subscriber.email,
                    status: subscriber.status,
                  }}
                />
              </div>
            ))}
          </div>

          <p className="text-center text-neutral-500 text-sm">
            Showing {result.subscribers.length} of {result.total} subscriber
            {result.total === 1 ? "" : "s"}
          </p>

          <Pagination
            basePath="/admin/subscribers"
            page={result.page}
            totalPages={result.totalPages}
            searchParams={{ q, status }}
          />
        </>
      )}
    </div>
  );
}
