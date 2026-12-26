import type { Metadata } from "next";
import Link from "next/link";
import { isBusy } from "@/components/console/row";
import { jobLine, stepNames, StoppedNote } from "@/components/console/work";
import { RefreshWhile } from "@/components/ui/refresh";
import { Notice } from "@/components/ui/state";
import { requirePerson } from "@/lib/auth";
import { crmLabel } from "@/lib/crm/label";
import { justFixed, stoppedList } from "@/lib/leads/queries";

export const metadata: Metadata = { title: "Stopped steps" };

export default async function StoppedSteps() {
  const person = await requirePerson();
  const [rows, fixed] = await Promise.all([stoppedList(person), justFixed(person)]);
  const crm = crmLabel();
  return (
    <div className="mx-auto w-full max-w-[860px] px-4 pt-5 pb-10 sm:px-6">
      <h1 className="text-[36px] md:text-[42px]">Stopped steps</h1>
      <p className="mt-2 mb-6 max-w-[62ch] text-base">
        A step is tried up to five times. If it still doesn’t work, or trying again can’t help, it
        waits here. Everything else on that lead goes on.
      </p>
      {fixed && (
        <p
          role="status"
          className="border-green mb-6 rounded-lg border-2 bg-white px-5 py-4 text-base"
        >
          <strong className="text-green">It worked:</strong> {stepNames(crm)[fixed.step]}, for{" "}
          <Link
            href={`/dashboard/leads/${fixed.id}`}
            className="font-bold wrap-anywhere underline underline-offset-3"
          >
            {fixed.name}
          </Link>
        </p>
      )}
      {rows.length === 0 ? (
        <Notice title="Nothing has stopped">
          <p>No request is waiting for you to look at it.</p>
        </Notice>
      ) : (
        <ul className="grid gap-7">
          {rows.map(({ lead, stopped }) => (
            <li key={stopped!.id}>
              <h2 data-data className="text-[26px] wrap-anywhere">
                <Link href={`/dashboard/leads/${lead.id}`}>{lead.name}</Link>
              </h2>
              <p className="text-soft mb-2.5">{jobLine(lead)}</p>
              <StoppedNote
                stopped={stopped!}
                person={person}
                crm={crm}
                main={rows.length === 1}
                running={isBusy({ lead, stopped })}
              />
            </li>
          ))}
        </ul>
      )}
      <RefreshWhile active={rows.some(isBusy)} />
    </div>
  );
}
