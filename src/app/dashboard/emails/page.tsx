import type { Metadata } from "next";
import Link from "next/link";
import { FitList } from "@/components/console/fit";
import { Filters, Pager, pageOf } from "@/components/console/pager";
import { Keep } from "@/components/ui/keep";
import { RefreshWhile } from "@/components/ui/refresh";
import { Notice } from "@/components/ui/state";
import { requirePerson } from "@/lib/auth";
import { emailList, isMailOnTheWay, KINDS, PAGE, type Kind } from "@/lib/leads/queries";
import { when } from "@/lib/when";

export const metadata: Metadata = { title: "Emails" };

export default async function Emails({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [person, query] = await Promise.all([requirePerson(), searchParams]);
  const kind =
    typeof query.kind === "string" && Object.hasOwn(KINDS, query.kind)
      ? (query.kind as Kind)
      : null;
  const page = pageOf(query.page);
  // Asked first: work that ends between the two questions has then left its email in the list.
  const coming = await isMailOnTheWay(person);
  const { rows, total } = await emailList(person, kind, page);
  const href = (show: Kind | null, to = 1) => {
    const search = new URLSearchParams();
    if (show) search.set("kind", show);
    if (to > 1) search.set("page", String(to));
    return `/dashboard/emails${search.size > 0 ? `?${search}` : ""}`;
  };
  const below = (
    <div className="bg-cool px-4 pb-6 md:px-5">
      <Pager page={page} pages={Math.ceil(total / PAGE)} href={(to) => href(kind, to)} />
    </div>
  );
  return (
    <div className="mx-auto w-full max-w-[1200px] pt-5 md:px-6 md:pb-12">
      <div className="px-4 md:px-0">
        <h1 className="text-[36px] md:text-[42px]">Emails</h1>
        <p className="mt-2 max-w-[62ch] text-base">
          Mail to people who asked for a quote stays here in this demo. Nobody gets it.
        </p>
      </div>
      <div className="px-4 py-4 md:px-0">
        <Filters
          label="Show"
          options={[
            { name: "Everything", href: href(null), on: kind === null },
            ...(Object.keys(KINDS) as Kind[]).map((show) => ({
              name: { ack: "Thank-yous", reply: "Replies", owner_alert: "Alerts to you" }[show],
              href: href(show),
              on: show === kind,
            })),
          ]}
        />
      </div>
      {rows.length === 0 ? (
        <div className="px-4 md:px-0">
          <Notice title="No emails here yet">
            <p>
              <Keep>
                A thank-you is written for every request, and a reply once you approve it.
              </Keep>
            </p>
          </Notice>
        </div>
      ) : (
        <div className="border-line border-t bg-white md:rounded-lg md:border">
          <FitList key={`${kind} ${page}`} what="emails" after={below}>
            {rows.map((mail) => (
              <li
                key={mail.id}
                className="border-line hover:bg-cool relative grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 border-b px-4 py-3 last:border-b-0 md:grid-cols-[110px_minmax(0,1fr)_minmax(0,1.6fr)_170px] md:items-center md:px-5"
              >
                <span className="text-soft order-3 md:order-none">{KINDS[mail.kind]}</span>
                <span className="font-bold wrap-anywhere">{mail.name}</span>
                <Link
                  href={`/dashboard/emails/${mail.id}`}
                  className="order-last col-span-full wrap-anywhere no-underline after:absolute after:inset-0 md:order-none md:col-span-1"
                >
                  <Keep>{mail.subject}</Keep>
                </Link>
                <span className="text-soft text-right text-sm">{when(mail.created_at)}</span>
              </li>
            ))}
          </FitList>
        </div>
      )}
      {rows.length === 0 && below}
      <RefreshWhile active={coming} />
    </div>
  );
}
