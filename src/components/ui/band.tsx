import { cn } from "@/lib/cn";
import type { Band } from "@/lib/scoring/finalize";

const SHAPES: Record<Band, string> = {
  hot: "bg-orange border-orange-word",
  warm: "half-filled border-ink",
  cold: "bg-white border-ink",
  spam: "crossed border-ink",
};
export const BAND_WORDS: Record<Band, string> = {
  hot: "Hot",
  warm: "Warm",
  cold: "Cold",
  spam: "Spam",
};

/** A shape and a word, never colour alone. `onOrange`: on the lead to call first. */
export function BandMark({ band, onOrange = false }: { band: Band; onOrange?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-sm font-bold",
        band === "hot" && !onOrange && "text-orange-word",
      )}
    >
      <i
        aria-hidden
        className={cn(
          "block size-[11px] shrink-0 border-2",
          onOrange && band === "hot" ? "border-ink bg-ink" : SHAPES[band],
        )}
      />
      {BAND_WORDS[band]}
    </span>
  );
}
