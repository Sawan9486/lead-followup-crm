"use client";

import { Button } from "@/components/ui/button";

export default function Broken({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto max-w-[760px] px-4 py-24 text-[18px]">
      <h1 className="text-[clamp(38px,7vw,60px)]">Something broke on our side</h1>
      <p className="mt-4">Try again in a moment. If you had sent a request before, it’s safe.</p>
      <Button look="main" size="lg" className="mt-8" onClick={reset}>
        Try again
      </Button>
    </main>
  );
}
