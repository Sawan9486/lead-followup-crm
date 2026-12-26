import type { ReactNode } from "react";
import { openConsole } from "@/app/login/actions";

/** Goes to the owner's side: with a request's token, straight to that request. */
export function OpenConsole({
  request,
  className,
  children,
}: {
  request?: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <form action={openConsole}>
      {request && <input type="hidden" name="request" value={request} />}
      <button type="submit" className={className}>
        {children}
      </button>
    </form>
  );
}
