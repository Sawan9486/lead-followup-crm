import { Fragment } from "react";

const TOGETHER = /(thank-you|DEMO-\d+|HR-\d+-\d+|\(\d{3}\) \d{3}-\d{4})/i;

/** Text in which words with a hyphen and numbers stay on one line. */
export function Keep({ children }: { children: string }) {
  return children.split(TOGETHER).map((part, index) =>
    index % 2 === 1 ? (
      <span key={index} className="whitespace-nowrap">
        {part}
      </span>
    ) : (
      <Fragment key={index}>{part}</Fragment>
    ),
  );
}
