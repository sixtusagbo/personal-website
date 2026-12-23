import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { adminExportSubscribers } from "@/lib/subscribers";
import { parseSubscriberStatus } from "@/lib/subscriber-status";

// Quote every cell, and neutralise leading characters that spreadsheets would
// otherwise treat as the start of a formula.
function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET(request: Request): Promise<NextResponse> {
  // Route handlers skip the admin layout, so the session check happens here.
  if (!(await isAuthenticated())) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const status = parseSubscriberStatus(searchParams.get("status") ?? undefined);
  const subscribers = await adminExportSubscribers({
    q: searchParams.get("q") ?? undefined,
    status,
  });

  const rows = [
    ["email", "status", "joined", "confirmed", "source"],
    ...subscribers.map((s) => [
      s.email,
      s.status,
      s.createdAt,
      s.confirmedAt ?? "",
      s.source ?? "",
    ]),
  ];
  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  const filename = `subscribers-${status ?? "all"}-${
    new Date().toISOString().split("T")[0]
  }.csv`;

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
