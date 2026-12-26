import Link from "next/link";
import { buttonStyle } from "@/components/ui/button";
import { cn } from "@/lib/cn";

export function Pager({
  page,
  pages,
  href,
}: {
  page: number;
  pages: number;
  href: (page: number) => string;
}) {
  if (pages < 2) return null;
  return (
    <nav aria-label="Pages" className="mt-6 flex items-center gap-4">
      {page > 1 && (
        <Link href={href(page - 1)} className={buttonStyle()}>
          Newer
        </Link>
      )}
      <span className="text-soft">
        Page {page} of {pages}
      </span>
      {page < pages && (
        <Link href={href(page + 1)} className={buttonStyle()}>
          Older
        </Link>
      )}
    </nav>
  );
}

/** One tap for one kind. Links, so the back button works. */
export function Filters({
  label,
  options,
}: {
  label: string;
  options: { name: string; href: string; on: boolean }[];
}) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-2">
      {options.map(({ name, href, on }) => (
        <Link
          key={name}
          href={href}
          aria-current={on ? "true" : undefined}
          className={cn(
            "border-ink inline-flex min-h-11 items-center rounded-md border-[1.5px] px-3.5 text-[15px] font-semibold no-underline",
            on ? "bg-ink text-white" : "hover:bg-cool bg-white",
          )}
        >
          {name}
        </Link>
      ))}
    </nav>
  );
}
export const pageOf = (value: unknown) => {
  const page = typeof value === "string" && /^\d{1,4}$/.test(value) ? Number(value) : 1;
  return Math.max(page, 1);
};
