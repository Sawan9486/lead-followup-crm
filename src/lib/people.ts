/** Who is using the console. A demo visitor sees and changes only their own copy. */
export type Person = { role: "owner" } | { role: "demo"; visitId: string };
