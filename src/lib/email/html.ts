/** HTML in which everything put in is escaped, unless it is already HTML made here. */
export class Html {
  readonly text: string;
  constructor(text: string) {
    this.text = text;
  }
}

const ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
export const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (c) => ENTITIES[c]!);

type Value = string | number | Html | Html[];

export function html(parts: TemplateStringsArray, ...values: Value[]): Html {
  const show = (value: Value): string =>
    value instanceof Html
      ? value.text
      : Array.isArray(value)
        ? value.map(show).join("")
        : escapeHtml(String(value));
  return new Html(
    parts.reduce((text, part, i) => text + part + (i < values.length ? show(values[i]!) : ""), ""),
  );
}
