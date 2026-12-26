import { Bone } from "@/components/ui/state";

export default function Loading() {
  return (
    <div role="status" className="mx-auto w-full max-w-[1200px] px-4 pt-6 sm:px-6">
      <span className="sr-only">Loading</span>
      <Bone className="h-10 w-56" />
      <div className="border-line mt-6 rounded-lg border bg-white">
        {[0, 1, 2, 3, 4, 5].map((row) => (
          <div key={row} className="border-line grid gap-2.5 border-b px-5 py-4 last:border-0">
            <Bone className="h-5 w-44" />
            <Bone className="h-4 w-3/5" />
          </div>
        ))}
      </div>
    </div>
  );
}
