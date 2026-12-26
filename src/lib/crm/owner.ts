/**
 * All visitors of the demo share one CRM account. Everything the app saves there carries the mark
 * of the copy it belongs to, and the contact's address carries it too, so two visitors who send
 * the same sample request get a contact and a deal each. Without a demo this isn't needed.
 */
export const ownerMark = (visitId: string | null): string =>
  `demo-${visitId ? visitId.replaceAll("-", "").slice(0, 12) : "house"}`;

/** What such a mark looks like. */
export const OWNER = /^demo-[0-9a-z]{5,12}$/;

/** megan@example.com becomes megan+demo-1a2b3c4d5e6f@example.com */
export function markedAddress(email: string, mark: string): string {
  const at = email.lastIndexOf("@");
  return `${email.slice(0, at)}+${mark}${email.slice(at)}`;
}
