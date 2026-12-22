import { NextResponse, type NextRequest } from "next/server";
import { confirmSubscriber } from "@/lib/subscribers";

// Mail scanners open every link in an email, so following the link must not
// subscribe anyone. It leads to a page whose button POSTs back here.
export async function GET(request: NextRequest) {
  const url = new URL("/newsletter", request.nextUrl.origin);
  url.searchParams.set("status", "confirm");
  url.searchParams.set("token", request.nextUrl.searchParams.get("token") ?? "");
  return NextResponse.redirect(url);
}

export async function POST(request: NextRequest) {
  const form = await request.formData().catch(() => null);
  const ok = await confirmSubscriber(String(form?.get("token") ?? ""));

  const url = new URL("/newsletter", request.nextUrl.origin);
  url.searchParams.set("status", ok ? "confirmed" : "invalid");
  return NextResponse.redirect(url, 303);
}
