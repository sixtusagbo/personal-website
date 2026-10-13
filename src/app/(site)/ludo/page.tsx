import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

// Set once the app is live on the App Store
const APP_STORE_URL: string | null = null;

const DESCRIPTION =
  "Play Ludo with friends right inside iMessage. 2 to 4 players, one turn per message, no accounts.";

export const metadata: Metadata = {
  title: "Ludo for iMessage",
  description: DESCRIPTION,
  // Game bubbles link here with the game in the query string; keep one canonical page
  alternates: { canonical: "/ludo" },
};

const STEPS = [
  "Install Ludo for iMessage on your iPhone or iPad.",
  "Go back to the conversation and tap the Ludo bubble.",
  "When it's your turn, roll and move. Your turn goes out as a message.",
];

export default function LudoPage() {
  return (
    <div className="pt-32 pb-20 min-h-[60vh] flex items-center">
      <div className="max-w-lg mx-auto px-6 text-center space-y-8">
        <Image
          src="/images/ludo-icon.png"
          alt="Ludo for iMessage icon"
          width={96}
          height={96}
          priority
          className="mx-auto rounded-3xl"
        />
        <div className="space-y-4">
          <h1 className="text-3xl md:text-4xl font-bold">Ludo for iMessage</h1>
          <p className="text-neutral-400 leading-relaxed text-balance">
            Someone sent you a game of Ludo. It&apos;s played inside Messages,
            so you need the app on an iPhone or iPad to join in.
          </p>
        </div>

        <ol className="text-left space-y-3 bg-neutral-900 border border-neutral-800 rounded-3xl p-6">
          {STEPS.map((step, index) => (
            <li key={step} className="flex gap-4 text-neutral-300">
              <span className="flex-shrink-0 w-7 h-7 rounded-full bg-neutral-800 text-sm font-semibold flex items-center justify-center">
                {index + 1}
              </span>
              <span className="leading-relaxed">{step}</span>
            </li>
          ))}
        </ol>

        {APP_STORE_URL ? (
          <a
            href={APP_STORE_URL}
            className="inline-block px-6 py-3 bg-white text-neutral-950 rounded-full font-semibold hover:bg-neutral-200 transition-colors">
            Get it on the App Store
          </a>
        ) : (
          <p className="inline-block px-6 py-3 border border-neutral-800 rounded-full text-neutral-400">
            Coming soon to the App Store
          </p>
        )}

        <p className="text-sm text-neutral-500">
          No accounts, no ads, no tracking.{" "}
          <Link
            href="/ludo/privacy"
            className="text-neutral-300 hover:text-white transition-colors underline underline-offset-4">
            Privacy policy
          </Link>
        </p>
      </div>
    </div>
  );
}
