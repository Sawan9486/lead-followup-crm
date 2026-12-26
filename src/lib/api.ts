/** The one shape of every error: a code for programs and a sentence for people. */
export const apiError = (
  status: number,
  code: string,
  message: string,
  fields?: Record<string, string>,
) =>
  Response.json(
    { error: { code, message, ...(fields && Object.keys(fields).length > 0 && { fields }) } },
    { status, headers: { "Cache-Control": "no-store" } },
  );

/** Reads a JSON object up to a limit. Null when it is too long or isn't one. */
export async function readJson(
  request: Request,
  maxBytes: number,
): Promise<Record<string, unknown> | null> {
  if (Number(request.headers.get("content-length") ?? 0) > maxBytes) return null;
  const text = await request.text();
  if (text.length > maxBytes) return null;
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}
