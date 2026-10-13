import type { Metadata } from "next";
import { readFile } from "node:fs/promises";
import path from "node:path";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { renderMarkdown } from "@/lib/markdown";

export const metadata: Metadata = {
  title: "Ludo for iMessage Privacy Policy",
  description: "Ludo for iMessage collects no information about you.",
  alternates: { canonical: "/ludo/privacy" },
};

export default async function LudoPrivacyPage() {
  const markdown = await readFile(
    path.join(process.cwd(), "src/content/ludo-privacy.md"),
    "utf8",
  );
  const html = await renderMarkdown(markdown);

  return (
    <div className="pt-32 pb-20">
      <div className="max-w-3xl mx-auto px-6 lg:px-8 space-y-8">
        <Link
          href="/ludo"
          className="inline-flex items-center gap-2 text-neutral-400 hover:text-white transition-colors group">
          <ArrowLeft
            size={16}
            className="group-hover:-translate-x-1 transition-transform"
          />
          Ludo for iMessage
        </Link>
        <article
          className="blog-prose prose prose-invert prose-neutral max-w-none"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </div>
    </div>
  );
}
