"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Loader2, Send, Trash2 } from "lucide-react";
import {
  deleteSubscriberAction,
  resendConfirmationAction,
} from "@/app/admin/actions";
import type { SubscriberStatus } from "@/lib/subscriber-status";

type RowSubscriber = {
  id: string;
  email: string;
  status: SubscriberStatus;
};

const buttonClass =
  "p-2.5 bg-neutral-800 rounded-xl text-neutral-400 hover:text-white hover:bg-neutral-700 transition-colors";

export default function SubscriberRowActions({
  subscriber,
}: {
  subscriber: RowSubscriber;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [copied, setCopied] = useState(false);
  const [resent, setResent] = useState(false);

  const copyEmail = async () => {
    await navigator.clipboard.writeText(subscriber.email);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const resend = () => {
    startTransition(async () => {
      const res = await resendConfirmationAction(subscriber.id);
      if (!res.ok) {
        alert(res.error);
        return;
      }
      setResent(true);
      setTimeout(() => setResent(false), 2000);
    });
  };

  const remove = () => {
    if (
      !confirm(
        `Remove ${subscriber.email} from the list? This cannot be undone.`
      )
    ) {
      return;
    }
    startTransition(async () => {
      await deleteSubscriberAction(subscriber.id);
      router.refresh();
    });
  };

  return (
    <div className="flex items-center gap-2 flex-shrink-0">
      {isPending && (
        <Loader2 size={16} className="animate-spin text-neutral-500" />
      )}
      <button
        onClick={copyEmail}
        aria-label="Copy email address"
        title="Copy email address"
        className={buttonClass}>
        {copied ? (
          <Check size={15} className="text-emerald-400" />
        ) : (
          <Copy size={15} />
        )}
      </button>
      {subscriber.status === "pending" && (
        <button
          onClick={resend}
          disabled={isPending}
          aria-label="Resend confirmation email"
          title="Resend confirmation email"
          className={buttonClass}>
          {resent ? (
            <Check size={15} className="text-emerald-400" />
          ) : (
            <Send size={15} />
          )}
        </button>
      )}
      <button
        onClick={remove}
        disabled={isPending}
        aria-label="Remove subscriber"
        title="Remove subscriber"
        className="p-2.5 bg-neutral-800 rounded-xl text-neutral-400 hover:text-red-400 hover:bg-neutral-700 transition-colors">
        <Trash2 size={15} />
      </button>
    </div>
  );
}
