import type { Filters, ToolSpec } from "./types.js";

// Same verb preset as MCP Slimmer, including camelCase and namespaced tools.
export function words(name: string): string[] {
  return name.replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

export function risky(name: string): boolean {
  const tokens = words(name);
  if (/^(get|list|read|describe|check)$/.test(tokens[0])) return false;
  return tokens.some(word => /^(delete|remove|destroy|drop|purge|revoke|truncate|wipe|terminate|reset|shutdown|overwrite|disable)$/.test(word));
}

// Glob matching with a single backtracking point. All other characters are literal.
export function matches(pattern: string, value: string): boolean {
  let i = 0, j = 0, star = -1, restart = 0;
  while (j < value.length) {
    if (pattern[i] === "*") { star = i++; restart = j; }
    else if (pattern[i] === "?" || pattern[i] === value[j]) { i++; j++; }
    else if (star >= 0) { i = star + 1; j = ++restart; }
    else return false;
  }
  while (pattern[i] === "*") i++;
  return i === pattern.length;
}

export function filterTools(tools: ToolSpec[], filters: Filters = {}): ToolSpec[] {
  const { allow = [], deny = [], selected, noDestructive, readOnly } = filters;
  const names = selected && new Set(selected);
  return tools.filter(t =>
    (!names || names.has(t.name)) &&
    (!noDestructive || !t.destructive) &&
    (!readOnly || (t.readOnly && !t.destructive)) &&
    (!allow.length || allow.some(g => matches(g, t.name))) &&
    !deny.some(g => matches(g, t.name))
  );
}
