"use client";

import { useFormStatus } from "react-dom";

/** Send button of Account → AI manager: the AI may take a few seconds, so the button says it is answering. */
export function ManagerSendButton({ label, busy }: { label: string; busy: string }) {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending} className="bg-brand px-5 py-2 text-white disabled:opacity-60" data-testid="manager-send">
      {pending ? busy : label}
    </button>
  );
}
