"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Download, Loader2, Search, X } from "lucide-react";
import {
  SUBSCRIBER_STATUSES,
  SUBSCRIBER_STATUS_LABELS,
} from "@/lib/subscriber-status";

type Counts = { total: number } & Record<string, number>;

export default function SubscriberFilters({ counts }: { counts: Counts }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const q = searchParams.get("q") ?? "";
  const activeStatus = searchParams.get("status") ?? "";

  const [searchValue, setSearchValue] = useState(q);
  const [isPending, startTransition] = useTransition();
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Keep the input in sync when the URL changes via back/forward
  const [prevQ, setPrevQ] = useState(q);
  if (prevQ !== q) {
    setPrevQ(q);
    setSearchValue(q);
  }

  const buildParams = (updates: Record<string, string | null>) => {
    const params = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(updates)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    params.delete("page");
    return params;
  };

  const href = (params: URLSearchParams, path = "/admin/subscribers") =>
    `${path}${params.size ? `?${params}` : ""}`;

  const onSearchChange = (value: string) => {
    setSearchValue(value);
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      const params = buildParams({ q: value.trim() || null });
      startTransition(() => router.replace(href(params), { scroll: false }));
    }, 300);
  };

  const tabs = [
    { value: "", label: "All", count: counts.total },
    ...SUBSCRIBER_STATUSES.map((status) => ({
      value: status,
      label: SUBSCRIBER_STATUS_LABELS[status],
      count: counts[status] ?? 0,
    })),
  ];

  return (
    <div className="flex flex-col lg:flex-row lg:items-center gap-4">
      <div className="relative flex-1 min-w-0">
        <Search
          size={16}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500"
        />
        <input
          type="search"
          value={searchValue}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search by email..."
          aria-label="Search subscribers by email"
          className="w-full bg-neutral-900 border border-neutral-800 rounded-xl px-10 py-2.5 text-sm focus:outline-none focus:border-neutral-600 placeholder-neutral-500"
        />
        {searchValue && (
          <button
            onClick={() => onSearchChange("")}
            aria-label="Clear search"
            className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-white">
            <X size={14} />
          </button>
        )}
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        {isPending && (
          <Loader2 size={16} className="animate-spin text-neutral-500" />
        )}
        <div
          className="flex items-center gap-1 flex-wrap"
          role="group"
          aria-label="Filter by status">
          {tabs.map(({ value, label, count }) => (
            <Link
              key={value || "all"}
              href={href(buildParams({ status: value || null }))}
              scroll={false}
              aria-current={activeStatus === value ? "true" : undefined}
              className={`px-3 py-2 rounded-xl text-sm font-medium transition-colors ${
                activeStatus === value
                  ? "bg-white text-neutral-950"
                  : "text-neutral-400 hover:text-white hover:bg-neutral-800"
              }`}>
              {label}
              <span className="ml-1.5 opacity-60">{count}</span>
            </Link>
          ))}
        </div>

        <a
          href={href(buildParams({}), "/admin/subscribers/export")}
          className="flex items-center gap-2 px-3 py-2 bg-neutral-900 border border-neutral-800 rounded-xl text-sm font-medium text-neutral-400 hover:text-white hover:border-neutral-600 transition-colors"
          title="Download the current view as CSV">
          <Download size={15} />
          CSV
        </a>
      </div>
    </div>
  );
}
