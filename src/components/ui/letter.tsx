import type { CSSProperties } from "react";

/** How high a letter gets when a line holds this many characters. */
export function letterHeight(text: string, perLine: number): number {
  const lines = text.split("\n").reduce((sum, line) => {
    if (line.trim() === "") return sum;
    let used = 0;
    let rows = 1;
    // Word by word, as a browser breaks it.
    for (const { length } of line.split(" ")) {
      if (used > 0 && used + 1 + length > perLine) [rows, used] = [rows + 1, 0];
      used += (used > 0 ? 1 : 0) + length;
      if (used > perLine) [rows, used] = [rows + Math.ceil(used / perLine) - 1, perLine];
    }
    return sum + rows;
  }, 0);
  const gaps = text.split("\n").filter((line) => line.trim() === "").length;
  // The facts in an alert are a table, and its rows are a little higher.
  const facts = text.split("\n").filter((line) => /^[A-Z][\w ]{1,12}: /.test(line)).length;
  return 64 + lines * 25 + gaps * 16 + facts * 8;
}

/**
 * An email as it would look. The frame may not run scripts, open windows or know this site, so
 * nothing a visitor typed can do anything here even if escaping ever failed. It can't tell its
 * height either, so that is worked out from the text. Links would lead nowhere inside the frame,
 * so there they are only shown.
 */
export function LetterFrame({ html, text, title }: { html: string; text: string; title: string }) {
  const heights = {
    "--small": `${letterHeight(text, 30)}px`,
    "--narrow": `${letterHeight(text, 38)}px`,
    "--wide": `${letterHeight(text, 82)}px`,
  } as CSSProperties;
  return (
    <iframe
      sandbox=""
      srcDoc={html.replaceAll('<a href="', '<a data-to="')}
      title={title}
      style={heights}
      className="block h-(--small) w-full bg-white min-[375px]:h-(--narrow) md:h-(--wide)"
    />
  );
}
