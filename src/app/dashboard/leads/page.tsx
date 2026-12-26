import type { Metadata } from "next";
import Link from "next/link";
import { freshSamples } from "../actions";
import { ActButton } from "@/components/console/act";
import { FitList } from "@/components/console/fit";
import { Filters, Pager, pageOf } from "@/components/console/pager";
import { jobLine } from "@/components/console/work";
import { BandMark } from "@/components/ui/band";
import { RefreshWhile } from "@/components/ui/refresh";
import { Notice } from "@/components/ui/state";
import { requirePerson } from "@/lib/auth";
import { allLeads, FILTERS, isFilter, PAGE, type Filter, type Lead } from "@/lib/leads/queries";
import { when } from "@/lib/when";

export const metadata: Metadata = { title: "All leads" };

const STATUS: Record<Lead["status"], string> = {
  received: "Running now",
  processing: "Running now",
  awaiting_approval: "Waiting for you",
  needs_attention: "A step stopped",
  replied: "Replied",
  spam: "Spam",
  closed: "Closed, no reply",
};
const EMPTY: Record<Filter, string> = {
  all: "No requests yet",
  waiting: "Nobody is waiting for you",
  running: "Nothing is running",
  away: "Nobody asked from far away",
  spam: "No spam",
  replied: "No replies sent yet",
};

export default async function AllLeads({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [person, query] = await Promise.all([requirePerson(), searchParams]);
  const filter: Filter = isFilter(query.show) ? query.show : "all";
  const page = pageOf(query.page);
  const { rows, total } = await allLeads(person, filter, page);
  const href = (show: Filter, to = 1) => {
    const search = new URLSearchParams();
    if (show !== "all") search.set("show", show);
    if (to > 1) search.set("page", String(to));
    return `/dashboard/leads${search.size > 0 ? `?${search}` : ""}`;
  };
  const below = (
    <div className="bg-cool px-4 pb-6 md:px-5">
      <Pager page={page} pages={Math.ceil(total / PAGE)} href={(to) => href(filter, to)} />
      {person.role === "owner" && (
        <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2">
          <ActButton act={freshSamples} fields={{}} busyLabel="Filling in">
            Put the sample leads back
          </ActButton>
          <p className="text-soft max-w-[48ch] text-[15px]">
            Replaces your 30 samples with fresh ones. Requests from the form stay.
          </p>
        </div>
      )}
    </div>
  );
  return (
    <div className="mx-auto w-full max-w-[1200px] pt-5 md:px-6 md:pb-12">
      <div className="flex items-baseline justify-between gap-4 px-4 md:px-0">
        <h1 className="text-[36px] md:text-[42px]">All leads</h1>
        <p className="text-soft">{total === 1 ? "1 lead" : `${total} leads`}</p>
      </div>
      <div className="px-4 py-4 md:px-0">
        <Filters
          label="Show"
          options={(Object.keys(FILTERS) as Filter[]).map((show) => ({
            name: FILTERS[show],
            href: href(show),
            on: show === filter,
          }))}
        />
      </div>
      {rows.length === 0 ? (
        <div className="px-4 md:px-0">
          <Notice title={EMPTY[filter]}>
            {filter === "all" ? (
              <p>Requests from the form on your site show up here.</p>
            ) : (
              <Link
                href="/dashboard/leads"
                className="text-ink inline-flex min-h-11 items-center font-semibold underline underline-offset-3"
              >
                Show everything
              </Link>
            )}
          </Notice>
        </div>
      ) : (
        <div className="border-line border-t bg-white md:rounded-lg md:border">
          <FitList key={filter + page} what="leads" after={below}>
            {rows.map((lead) => (
              <li
                key={lead.id}
                className="border-line hover:bg-cool relative grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 border-b px-4 py-3 last:border-b-0 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1.5fr)_150px_170px_90px] md:items-center md:px-5"
              >
                <Link
                  href={`/dashboard/leads/${lead.id}`}
                  className="font-bold wrap-anywhere no-underline after:absolute after:inset-0"
                >
                  {lead.name}
                </Link>
                <span className="text-soft order-3 wrap-anywhere md:order-none">
                  {jobLine(lead)}
                </span>
                <span className="order-4 text-right md:order-none md:text-left">
                  {STATUS[lead.status]}
                </span>
                <span className="text-soft order-5 text-sm md:order-none">
                  {when(lead.created_at)}
                </span>
                <span className="flex items-center justify-end gap-2.5">
                  {lead.band && <BandMark band={lead.band} />}
                  {lead.score !== null && (
                    <b className="sign min-w-[1.05em] text-right text-[22px]">{lead.score}</b>
                  )}
                </span>
              </li>
            ))}
          </FitList>
        </div>
      )}
      {rows.length === 0 && below}
      <RefreshWhile
        active={rows.some(({ status }) => status === "received" || status === "processing")}
      />
    </div>
  );
}
