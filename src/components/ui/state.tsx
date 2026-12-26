import type { ReactNode } from "react";

/** An empty list, or something that didn't work: one sentence, and what to do. */
export function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="border-line rounded-lg border bg-white px-6 py-8">
      <h2 className="text-[26px]">{title}</h2>
      {children && <div className="text-soft mt-2 max-w-[60ch] text-base">{children}</div>}
    </div>
  );
}

/** A grey line where text is on its way. */
export function Bone({ className = "" }: { className?: string }) {
  return <span aria-hidden className={`bg-line block animate-pulse rounded-sm ${className}`} />;
}
