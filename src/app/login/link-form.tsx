"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { askForLink } from "./actions";

export function LinkForm() {
  const [state, send, busy] = useActionState(askForLink, null);
  if (state?.sent)
    return (
      <p role="status" className="text-[17px]">
        {state.message}
      </p>
    );
  const wrong = state ? "link-error" : undefined;
  return (
    <form action={send} noValidate className="grid max-w-[420px] gap-3">
      <label className="font-semibold">
        Email
        <input
          name="email"
          type="email"
          autoComplete="email"
          required
          aria-invalid={state ? true : undefined}
          aria-describedby={wrong}
          className="border-field mt-1.5 block h-[46px] w-full rounded-md border-[1.5px] bg-white px-3 font-normal"
        />
      </label>
      {state && (
        <p id="link-error" role="alert" className="text-red font-semibold">
          {state.message}
        </p>
      )}
      <Button type="submit" busy={busy} busyLabel="Sending" className="justify-self-start">
        Email me a sign-in link
      </Button>
    </form>
  );
}
