// Convert our Gemini-style (OpenAPI subset) schemas to standard JSON Schema for OpenAI-compatible APIs.

export function toJsonSchema(schema: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  const type = typeof schema.type === "string" ? schema.type.toLowerCase() : undefined;

  if (type) out.type = schema.nullable ? [type, "null"] : type;
  if (schema.enum) out.enum = schema.nullable ? [...schema.enum, null] : schema.enum;
  if (schema.description) out.description = schema.description;

  if (type === "object") {
    out.properties = Object.fromEntries(
      Object.entries(schema.properties ?? {}).map(([k, v]) => [k, toJsonSchema(v as Record<string, any>)]),
    );
    if (schema.required) out.required = schema.required;
    out.additionalProperties = false;
  }
  if (type === "array" && schema.items) out.items = toJsonSchema(schema.items);
  return out;
}
