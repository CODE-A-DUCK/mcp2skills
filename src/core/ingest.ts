import { risky, words } from "./filter.js";
import { brief, isObject, obj, strings } from "./schema.js";
import type { Catalog, Mirror } from "./types.js";

type Obj = Record<string, unknown>;
const headerToken = /^[!#$%&'*+.^_\x60|~a-zA-Z0-9-]+$/;

function toolName(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value)) {
    throw new Error("Each tool needs a non-empty, single-line name.");
  }
  return value;
}

// Only annotations reachable exclusively through properties are allowed.
function mirrors(schema: Obj): Mirror[] | null {
  const out: Mirror[] = [];
  const names = new Set<string>();
  function walk(value: unknown, path: string[] | null, depth: number): boolean {
    if (depth > 80) return false;
    const s = obj(value);
    if (Object.hasOwn(s, "x-mcp-header")) {
      const name = s["x-mcp-header"], type = s.type;
      if (!path?.length || typeof name !== "string" || !headerToken.test(name) ||
          names.has(name.toLowerCase()) || (type !== "integer" && type !== "string" && type !== "boolean")) return false;
      names.add(name.toLowerCase());
      out.push({ name, type, path });
    }
    for (const [key, node] of Object.entries(s)) {
      if (["properties", "$defs", "definitions", "patternProperties", "dependentSchemas"].includes(key)) {
        for (const [k, v] of Object.entries(obj(node))) {
          if (!walk(v, path && key === "properties" ? [...path, k] : null, depth + 1)) return false;
        }
      } else if (["items", "prefixItems", "additionalProperties", "oneOf", "allOf", "anyOf", "if",
                  "then", "else", "not", "contains", "unevaluatedProperties", "propertyNames"].includes(key)) {
        for (const child of Array.isArray(node) ? node : [node]) {
          if (!walk(child, null, depth + 1)) return false;
        }
      }
    }
    return true;
  }
  return walk(schema, [], 0) ? out : null;
}

export const actions = /^(get|list|create|update|delete|remove|add|read|write|search|find|fetch|set|query|describe|ask)$/;

function resource(parts: string[], prefix?: string) {
  if (parts.length > 2 && parts[0] === prefix) parts = parts.slice(1);
  const tokens = actions.test(parts[0]) ? parts.slice(1)
    : actions.test(parts.at(-1)!) ? parts.slice(0, -1) : parts.slice(0, 1);
  const key = tokens.join("-");
  return /^[a-z0-9-]{1,48}$/.test(key) && !/^(con|prn|aux|nul|com\d|lpt\d)$/.test(key) ? key : "general";
}

export function ingest(raw: string): Catalog {
  let input;
  try { input = JSON.parse(raw.replace(/^\uFEFF/, "")); }
  catch { throw new Error("Invalid JSON. Paste a tools/list response."); }
  const root = obj(input);
  const result = obj(root.result);
  const list = Array.isArray(input) ? input : root.tools ?? result.tools;
  if (!Array.isArray(list) || !list.length) throw new Error("Expected a non-empty MCP tools/list JSON catalog.");
  if (root.nextCursor || result.nextCursor) throw new Error("Incomplete snapshot. Merge all pages first.");
  const seen = new Set<string>();
  const names = list.map(entry => toolName(obj(entry).name));
  const tokens = names.map(name => words(name).filter(w => !/^\d+$/.test(w)));
  const counts = new Map<string, number>();
  for (const [first] of tokens) counts.set(first, (counts.get(first) ?? 0) + 1);
  const prefix = [...counts].find(([key, n]) => !actions.test(key) && n > names.length * 0.75)?.[0];
  const tools = list.map((entry, i) => {
    const tool = obj(entry), name = names[i];
    if (seen.has(name)) throw new Error("Duplicate tool name.");
    seen.add(name);
    const schema = obj(tool.inputSchema);
    if ((tool.inputSchema !== undefined && !isObject(tool.inputSchema)) ||
        (schema.type !== undefined && schema.type !== "object") ||
        (schema.properties !== undefined && !isObject(schema.properties)) ||
        (schema.required !== undefined && (!Array.isArray(schema.required) || strings(schema.required).length !== schema.required.length))) {
      throw new Error("Expected an object inputSchema with string required keys.");
    }
    const headers = mirrors(schema);
    if (!headers) throw new Error("Invalid x-mcp-header annotation or excessive schema depth.");
    const annotations = obj(tool.annotations);
    return { name, group: resource(tokens[i], prefix), summary: brief(tool.description) || brief(tool.title),
      destructive: risky(name) || annotations.destructiveHint === true,
      readOnly: annotations.readOnlyHint === true,
      required: strings(schema.required), schema, mirrors: headers };
  });
  const keys = new Set(tools.map(t => t.group));
  for (const t of tools) {
    const key = t.group;
    const plural = /[^aeiou]y$/.test(key) ? key.slice(0, -1) + "ies"
      : /(s|x|z|ch|sh)$/.test(key) ? key + "es" : key + "s";
    if (key !== "general" && keys.has(plural)) t.group = plural;
  }
  return { tools, inputBytes: new TextEncoder().encode(raw).length };
}
