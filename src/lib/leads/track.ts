import type { StepName } from "../db/schema.ts";
import { clock, exactClock, when } from "../when.ts";
import type { Detail } from "./queries.ts";

export type PointState = "done" | "failed" | "running" | "you" | "next" | "skipped";
export interface Try {
  ok: boolean;
  running: boolean;
  words: string;
  time: string;
}
export interface Point {
  key: "form" | "score" | "crm" | "draft" | "you" | "sent";
  title: string;
  state: PointState;
  lines: string[];
  /** Only the CRM shows every try. */
  tries: Try[];
}
export type TrackData = Pick<
  Detail,
  "lead" | "score" | "drafts" | "steps" | "running" | "activeRuns" | "starting" | "link"
>;

type StepRow = Detail["steps"][number];
const MOST_TRIES = 4;

/** What went wrong, in two words for the track. */
export function shortReason(code: string | null): string {
  if (!code) return "Failed";
  if (/_(TIMEOUT|OFFLINE|5\d\d)$/.test(code)) return "No answer";
  if (code.endsWith("_429")) return "Too busy";
  if (/_(401|403)$/.test(code) || code === "AI_KEY") return "Key refused";
  if (code === "INTERRUPTED") return "Interrupted";
  if (code === "CRM_BUSY") return "Had to wait";
  if (/_4\d\d$|REFUSED/.test(code)) return "Refused";
  return "Failed";
}

const RECEIPTS: Record<string, string> = {
  spam: "Not needed, it’s spam",
  out_of_area: "Outside your area",
};

/** The way of a request in six points, from what is on record. */
export function buildTrack(
  { lead, score, drafts, steps, running, activeRuns, starting, link }: TrackData,
  crmName: string,
): Point[] {
  /** The tries of the latest run in which this step came up. */
  const latest = (step: StepName): StepRow[] => {
    const all = steps.filter((row) => row.step === step);
    const last = all.at(-1);
    return last ? all.filter((row) => row.run_id === last.run_id) : [];
  };
  const last = (step: StepName) => latest(step).at(-1);
  const isActive = (row: StepRow) => activeRuns.includes(row.run_id);
  /** Between two tries: not running, but not over either. */
  const triesAgain = (step: StepName) => {
    const row = last(step);
    return !!row && row.status === "failed" && isActive(row);
  };
  /** Running only while it really is. Something that waits its turn is still to come. */
  const stateOf = (step: StepName): PointState => {
    const row = last(step);
    if (!row || triesAgain(step) || starting.includes(step)) return "next";
    if (row.status === "succeeded") return "done";
    if (row.status === "skipped") return "skipped";
    return row.status === "started" && isActive(row) ? "running" : "failed";
  };
  const point = (
    key: Point["key"],
    title: string,
    state: PointState,
    lines: (string | false | null | undefined)[],
    tries: Try[] = [],
  ): Point => ({
    key,
    title,
    state,
    lines: lines.filter((line) => typeof line === "string"),
    tries,
  });

  const robot = lead.spam_reason === "honeypot" || lead.spam_reason === "fill_time";
  const form = point("form", "Form", "done", [
    when(lead.created_at),
    last("ack_email")?.status === "succeeded" && "Thank-you email written",
    last("ack_email")?.status === "failed" && !running && "Thank-you email stopped",
  ]);
  if (robot)
    return [
      form,
      point("score", "Score", "skipped", ["Not needed, a robot sent it"]),
      point("crm", crmName, "skipped", []),
      point("draft", "Draft", "skipped", []),
      point("you", "You", "skipped", ["Nothing to do"]),
      point("sent", "Sent", "skipped", []),
    ];

  const scoring = stateOf("score");
  /** What a step waits for, while the queue is at work. */
  const waitingFor = (step: StepName): string | false =>
    triesAgain(step)
      ? "Trying again soon"
      : running &&
        (step === "score" || starting.includes(step)
          ? "Starting"
          : scoring === "done"
            ? "Up next"
            : "After the score");
  const alerted = last("notify_owner")?.status === "succeeded";
  const scoreLines =
    score && !["running", "next"].includes(scoring)
      ? [`${score.score} of 100, ${score.band}`, alerted && "You were alerted"]
      : [
          scoring === "running"
            ? "Reading the request"
            : scoring === "failed"
              ? shortReason(last("score")!.error_code)
              : waitingFor("score"),
        ];

  const crmRows = latest("crm_sync").filter(({ status }) => status !== "skipped");
  const crm = stateOf("crm_sync");
  const tries = crmRows.slice(-MOST_TRIES).map((row) => ({
    ok: row.status === "succeeded",
    running: row.status === "started",
    words:
      row.status === "succeeded"
        ? "Saved"
        : row.status === "started"
          ? "Trying"
          : shortReason(row.error_code),
    time: exactClock(row.started_at),
  }));
  const failures = crmRows.filter(({ status }) => status === "failed").length;
  const codes = [
    ...new Set(crmRows.flatMap((row) => /_(\d{3})$/.exec(row.error_code ?? "")?.[1] ?? [])),
  ];
  const crmTitle =
    crm === "done" && failures > 0
      ? `${crmName}: worked on try ${crmRows.length}`
      : crm === "failed"
        ? `${crmName}: stopped`
        : crmName;
  // The sample leads come with the tries they had. Nothing of them was ever sent to a CRM.
  const kept = link
    ? "One contact, one deal."
    : lead.is_sample
      ? "A recorded example, not in the CRM."
      : "Saved.";
  const crmLines =
    crm === "done"
      ? [
          failures > 0 && codes.length > 0
            ? `Error ${codes.join(" and ")}${failures > 1 ? (failures === 2 ? " twice" : `, ${failures} times`) : ""}. ${kept}`
            : kept,
        ]
      : crm === "running"
        ? [failures > 0 ? "Trying once more" : "Saving"]
        : crm === "failed"
          ? ["Needs a look"]
          : crm === "skipped"
            ? [RECEIPTS[last("crm_sync")!.skip_reason ?? ""]]
            : [waitingFor("crm_sync")];

  const active = drafts.find(({ status }) => status !== "discarded");
  const own = active?.source === "person";
  const drafting = stateOf("draft_reply");
  const draftState: PointState = active
    ? "done"
    : drafts.length > 0 && drafting === "done"
      ? "skipped"
      : drafting;
  const draftLines = active
    ? [
        own
          ? "Written by you"
          : active.edited
            ? "Written, changed by you"
            : active.status === "blocked"
              ? "Written"
              : "Written and checked",
        active.status === "blocked" ? "One check failed" : clock(active.created_at),
      ]
    : [
        draftState === "running"
          ? "Writing"
          : draftState === "failed"
            ? shortReason(last("draft_reply")!.error_code)
            : drafts.length > 0
              ? "You discarded it"
              : draftState === "next"
                ? waitingFor("draft_reply")
                : RECEIPTS[last("draft_reply")?.skip_reason ?? ""],
      ];

  const sent = drafts.find(({ status }) => status === "sent");
  const sending = drafts.some(({ status }) => status === "sending");
  const sendFailed = sending && !running && last("send_reply")?.status === "failed";
  const youState: PointState =
    sent || sending ? "done" : active ? "you" : draftState === "skipped" ? "skipped" : "next";
  return [
    form,
    point("score", "Score", scoring === "failed" && score ? "done" : scoring, scoreLines),
    point("crm", crmTitle, crm, crmLines, failures > 0 ? tries : []),
    point("draft", "Draft", draftState, draftLines),
    point("you", "You", youState, [
      youState === "you"
        ? active?.status === "blocked"
          ? "Waiting for your fix"
          : "Waiting for your OK"
        : youState === "done"
          ? "Approved"
          : youState === "next" && "After the draft",
    ]),
    point(
      "sent",
      "Sent",
      sent
        ? "done"
        : sendFailed
          ? "failed"
          : sending && stateOf("send_reply") === "running"
            ? "running"
            : youState === "skipped"
              ? "skipped"
              : "next",
      [
        sent
          ? when(sent.updated_at)
          : sendFailed
            ? "Stopped"
            : sending
              ? "On its way"
              : youState !== "skipped" && "After your OK",
      ],
    ),
  ];
}

/** The same track for the person who sent the request: there, "you" would be somebody else. */
export const forSender = (points: Point[]): Point[] =>
  points.map((point) => ({
    ...point,
    title: point.key === "you" ? "Owner" : point.title,
    lines: point.lines.map((line) =>
      line
        .replace("You were alerted", "The owner was alerted")
        .replace(/your (OK|fix)/, "the owner’s $1")
        .replace("your area", "the area"),
    ),
  }));
