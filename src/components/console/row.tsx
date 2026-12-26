import { CircleAlert, LoaderCircle, Mail, Phone } from "lucide-react";
import Link from "next/link";
import { BandMark } from "@/components/ui/band";
import { buttonStyle } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { Row } from "@/lib/leads/queries";
import { jobLine, nextWords, stepNames, telOf } from "./work";

const BUSY = ["received", "processing"];

/** One lead to call. The whole row opens it: beside the list if there is room, else as a page. */
export function CallRow({
  row: { lead, stopped },
  place,
  selected,
  crm,
}: {
  row: Row;
  place: number;
  selected: boolean;
  crm: string;
}) {
  const first = place === 1;
  const busy = BUSY.includes(lead.status);
  const next = nextWords(lead.next_step);
  const Icon = next?.startsWith("Call") ? Phone : Mail;
  const over = "absolute inset-0 focus-visible:-outline-offset-4";
  return (
    <div
      className={cn(
        "relative grid grid-cols-[30px_1fr_auto] items-start gap-x-3 px-4 py-3 sm:px-6 lg:grid-cols-[46px_1fr_auto] lg:gap-x-3.5 lg:py-2.5",
        first ? "bg-orange lg:py-3.5" : "border-line border-t",
        selected && !first && "lg:bg-cool lg:shadow-[inset_6px_0_0_var(--color-ink)]",
      )}
    >
      <Link href={`/dashboard/leads/${lead.id}`} className={`${over} lg:hidden`}>
        <span className="sr-only">Open {lead.name}</span>
      </Link>
      <Link
        href={first ? "/dashboard" : `/dashboard?lead=${lead.id}`}
        aria-current={selected ? "true" : undefined}
        className={`${over} hidden lg:block`}
        scroll={false}
      >
        <span className="sr-only">Show {lead.name}</span>
      </Link>
      <span
        className={cn(
          "sign text-center",
          first ? "text-[40px] lg:text-[52px]" : "text-soft text-[30px] lg:text-[34px]",
        )}
      >
        {place}
      </span>
      <div className="min-w-0">
        <h2 data-data className={cn("wrap-anywhere", first ? "text-[28px]" : "text-[22px]")}>
          {lead.name}
        </h2>
        <p className={cn("mt-0.5 text-sm wrap-anywhere", !first && "text-soft")}>{jobLine(lead)}</p>
        {lead.key_reason && lead.band !== "cold" && (
          <p
            className={cn("mt-1 wrap-anywhere", first ? "text-base font-semibold" : "text-[15px]")}
          >
            {lead.key_reason}
          </p>
        )}
        {stopped ? (
          <p className={cn("mt-1 flex items-center gap-2 text-sm font-bold", !first && "text-red")}>
            <CircleAlert aria-hidden className="size-4 shrink-0" />
            Stopped: {stepNames(crm)[stopped.step].toLowerCase().replace(crm.toLowerCase(), crm)}
          </p>
        ) : busy ? (
          <p className="mt-1 flex items-center gap-2 text-sm font-bold">
            <LoaderCircle aria-hidden className="size-4 shrink-0 animate-spin" />
            Running now
          </p>
        ) : (
          next &&
          lead.band !== "cold" && (
            <p
              className={cn(
                "mt-1 flex items-center gap-2 text-sm font-bold",
                first && "hidden lg:flex",
              )}
            >
              <Icon aria-hidden className="size-4 shrink-0" />
              {next}
            </p>
          )
        )}
      </div>
      <div className="grid justify-items-end">
        <span className={cn("sign", first ? "text-[44px]" : "text-[32px]")}>
          {lead.score ?? <span aria-label="No score yet">–</span>}
        </span>
        {lead.band && <BandMark band={lead.band} onOrange={first} />}
      </div>
      {first && lead.phone && (
        <a
          href={telOf(lead.phone)}
          className={`${buttonStyle("outline", "lg")} relative col-span-full mt-3.5 lg:hidden`}
        >
          <Phone aria-hidden className="size-5" />
          Call {lead.phone}
        </a>
      )}
    </div>
  );
}

export const isBusy = ({ lead }: Row) => BUSY.includes(lead.status);
