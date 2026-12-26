import Link from "next/link";
import { buttonStyle } from "@/components/ui/button";
import { Notice } from "@/components/ui/state";

export default function NotHere() {
  return (
    <div className="mx-auto w-full max-w-[760px] px-4 py-10 sm:px-6">
      <h1 className="mb-5 text-[40px]">It isn’t here any more</h1>
      <Notice title="Nothing under this address">
        <p>Requests in this demo are deleted every night.</p>
        <Link href="/dashboard" className={`${buttonStyle("main")} mt-5`}>
          Back to the call list
        </Link>
      </Notice>
    </div>
  );
}
