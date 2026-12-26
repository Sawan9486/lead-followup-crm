import { z } from "zod";

type Node = { [key: string]: unknown };

/** The JSON Schema that is sent. Size limits aren't supported there; they are checked afterwards. */
export const wireSchema = (schema: z.ZodType): Node =>
  simplify(z.toJSONSchema(schema, { target: "draft-2020-12" }) as Node);

function simplify(node: Node): Node {
  if (node.enum) return { type: "string", enum: node.enum };
  if (node.type === "array") return { type: "array", items: simplify(node.items as Node) };
  if (node.type !== "object") return { type: node.type };
  const properties = Object.entries(node.properties as Record<string, Node>);
  return {
    type: "object",
    properties: Object.fromEntries(properties.map(([name, child]) => [name, simplify(child)])),
    required: properties.map(([name]) => name),
    additionalProperties: false,
  };
}
