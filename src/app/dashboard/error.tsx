"use client";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/state";

export default function Broken({ reset }: { reset: () => void }) {
  return (
    <div className="mx-auto w-full max-w-[760px] px-4 py-10 sm:px-6">
      <Notice title="This didn’t load">
        <p>Your leads are safe. The steps go on without this page.</p>
        <Button look="main" className="mt-5" onClick={reset}>
          Try again
        </Button>
      </Notice>
    </div>
  );
}
