import {
  Check,
  Database,
  FileText,
  Gauge,
  LoaderCircle,
  Minus,
  Pencil,
  Send,
  User,
  X,
  type LucideIcon,
} from "lucide-react";
import type { CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { Keep } from "./keep";
import type { Point, PointState, Try } from "@/lib/leads/track";

const ICONS: Record<Point["key"], LucideIcon> = {
  form: FileText,
  score: Gauge,
  crm: Database,
  draft: Pencil,
  you: User,
  sent: Send,
};
const NODES: Record<PointState, string> = {
  done: "bg-ink text-white",
  running: "border-ink border-[3px] bg-white text-ink",
  failed: "border-red border-[3px] bg-white text-red",
  you: "bg-orange text-ink",
  next: "border-soft border-2 bg-white text-soft",
  skipped: "border-soft border-2 bg-white text-soft",
};
const STATE_WORDS: Record<PointState, string> = {
  done: "Done",
  running: "Running now",
  failed: "Stopped",
  you: "Your turn",
  next: "Still to come",
  skipped: "Left out",
};

function Node({ state, icon: Icon }: { state: PointState; icon: LucideIcon }) {
  const Shown =
    state === "running"
      ? LoaderCircle
      : state === "failed"
        ? X
        : state === "skipped"
          ? Minus
          : Icon;
  return (
    <span
      aria-hidden
      className={cn(
        "relative z-10 grid size-10 shrink-0 place-items-center rounded-full",
        NODES[state],
      )}
    >
      <Shown className={cn("size-5", state === "running" && "animate-spin")} strokeWidth={2.5} />
    </span>
  );
}

/** The line from one point to the next: full where the work has been, dotted where it hasn't. */
function Line({ reached, across }: { reached: boolean; across: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "absolute top-5 bottom-[-20px] left-[18px] w-1",
        reached ? "bg-ink" : "dotted-down",
        across && "lg:top-[18px] lg:right-0 lg:bottom-auto lg:left-0 lg:h-1 lg:w-auto",
        across && !reached && "lg:dotted-across",
      )}
    />
  );
}

function Tries({ tries, across, more }: { tries: Try[]; across: boolean; more: boolean }) {
  return (
    <ol className={cn("mt-2 grid gap-3", across && "lg:mt-0 lg:flex lg:gap-0")}>
      {tries.map((entry, index) => (
        <li
          key={index}
          className={cn("relative flex items-center gap-3", across && "lg:block lg:flex-1 lg:pr-2")}
        >
          {(more || index < tries.length - 1) && <Line reached across={across} />}
          <Node state={entry.running ? "running" : entry.ok ? "done" : "failed"} icon={Check} />
          <p className={cn("text-sm leading-snug", across && "lg:mt-2")}>
            <span className={cn("block font-bold", !entry.ok && !entry.running && "text-red")}>
              <span className="sr-only">Try {index + 1}: </span>
              {entry.words}
            </span>
            <span className="text-soft whitespace-nowrap">{entry.time}</span>
          </p>
        </li>
      ))}
    </ol>
  );
}

/** The way of a request through the steps. `across`: side by side on a wide screen. */
export function Track({ points, across = true }: { points: Point[]; across?: boolean }) {
  const columns = {
    "--columns": points
      .map(({ tries }) =>
        tries.length > 1 ? `minmax(0,${0.45 + tries.length * 0.55}fr)` : "minmax(0,1fr)",
      )
      .join(" "),
  } as CSSProperties;
  return (
    <ol
      aria-label="Steps of this request"
      style={columns}
      className={cn("grid gap-5", across && "lg:grid-cols-(--columns) lg:gap-0")}
    >
      {points.map((point, index) => {
        const following = points[index + 1];
        const reached = !!following && !["next", "skipped"].includes(following.state);
        const words = (
          <div
            className={cn(point.tries.length > 0 ? cn("pl-[52px]", across && "lg:pl-0") : "pt-1.5")}
          >
            <h3 className="text-[21px]">
              {point.title}
              <span className="sr-only">. {STATE_WORDS[point.state]}</span>
            </h3>
            {point.lines.map((line) => (
              <p
                key={line}
                className={cn(
                  "text-sm leading-snug",
                  point.state === "you" ? "font-bold" : "text-soft",
                  point.state === "failed" && "text-red font-semibold",
                )}
              >
                <Keep>{line}</Keep>
              </p>
            ))}
          </div>
        );
        return (
          <li
            key={point.key}
            className={cn("relative", across && point.tries.length === 0 && "lg:pr-3")}
          >
            {point.tries.length > 0 ? (
              <div
                className={cn(
                  "flex flex-col",
                  across && "lg:flex-col-reverse lg:justify-end lg:gap-2",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "bg-ink absolute top-[-20px] left-[18px] h-20 w-1",
                    across && "lg:hidden",
                  )}
                />
                <div
                  className={cn(
                    "relative",
                    across && "lg:border-ink lg:mr-5 lg:border-t-2 lg:pt-2",
                  )}
                >
                  {words}
                </div>
                <Tries tries={point.tries} across={across} more={reached} />
              </div>
            ) : (
              <>
                {following && <Line reached={reached} across={across} />}
                <div className={cn("flex gap-3", across && "lg:block")}>
                  <Node state={point.state} icon={ICONS[point.key]} />
                  {words}
                </div>
              </>
            )}
          </li>
        );
      })}
    </ol>
  );
}
