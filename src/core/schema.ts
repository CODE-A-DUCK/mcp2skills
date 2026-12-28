type Obj = Record<string, unknown>;
export const isObject = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
export const obj = (v: unknown): Obj => isObject(v) ? v : {};
export const list = (v: unknown): unknown[] => Array.isArray(v) ? v : [];
export const strings = (v: unknown) => list(v).filter((x): x is string => typeof x === "string");

export function brief(v: unknown, limit = 100): string {
  if (typeof v !== "string") return "";
  const s = v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, " ")
    .replace(/\s+/gu, " ").trim().split(/(?<=[.!?。！？])\s/u, 1)[0];
  return s.length > limit ? s.slice(0, limit - 1).replace(/[\uD800-\uDBFF]$/, "").trimEnd() + "…" : s;
}

export function resolve(root: Obj, value: unknown): Obj {
  let current = obj(value);
  const seen = new Set<string>();
  while (typeof current.$ref === "string") {
    const ref = current.$ref;
    if (!ref.startsWith("#/")) throw new Error("Only local #/ references are supported. Bundle external references first.");
    if (seen.has(ref) || seen.size > 60) throw new Error("Circular or overly deep reference chain.");
    seen.add(ref);
    let target: unknown = root;
    for (const part of decodeURIComponent(ref.slice(2)).split("/")) {
      const key = part.replace(/~1/g, "/").replace(/~0/g, "~");
      if (!isObject(target) || !Object.hasOwn(target, key)) throw new Error("Unresolved local reference.");
      target = target[key];
    }
    current = obj(target);
  }
  return current;
}

const formats = new Map([
  ["email", "user@example.com"], ["date", "2026-01-01"], ["date-time", "2026-01-01T00:00:00Z"],
  ["uuid", "00000000-0000-4000-8000-000000000001"], ["uri", "https://example.com"],
  ["ipv4", "192.0.2.1"], ["ipv6", "2001:db8::1"], ["hostname", "example.com"], ["time", "12:00:00Z"]
]);

function stringExample(s: Obj) {
  const value = formats.get(String(s.format)) ?? "example";
  const min = typeof s.minLength === "number" ? Math.min(256, s.minLength) : 0;
  return value.padEnd(min, "x").slice(0, typeof s.maxLength === "number" ? s.maxLength : undefined);
}

// Do not expand a recursive schema into an unbounded example.
export function example(root: Obj, input: unknown, parents: Obj[] = [], quota = { left: 256 }): unknown {
  if (--quota.left < 0) return null;
  const base = resolve(root, input);
  if (parents.length > 6 || parents.includes(base)) return null;
  const next = (child: unknown) => example(root, child, [...parents, base], quota);
  let s = base;
  for (const part of list(base.allOf)) {
    const other = resolve(root, part);
    s = { ...s, ...other, properties: { ...obj(s.properties), ...obj(other.properties) },
      required: [...strings(s.required), ...strings(other.required)] };
  }
  if ("const" in s) return s.const;
  if (Array.isArray(s.examples) && s.examples.length) return s.examples[0];
  if ("default" in s) return s.default;
  if (Array.isArray(s.enum)) return s.enum[0] ?? null;
  const variant = list(s.oneOf ?? s.anyOf).find(v => isObject(v) && v.type !== "null" && Object.keys(v).length);
  if (variant) return next(variant);
  switch (s.type ?? (s.properties ? "object" : undefined)) {
    case "string": return stringExample(s);
    case "integer":
    case "number": return s.minimum ?? (typeof s.maximum === "number" ? Math.min(1, s.maximum) : 1);
    case "boolean": return true;
    case "array": {
      const n = typeof s.minItems === "number" ? s.minItems : 0;
      return n > 0 && n <= Math.min(16, quota.left) && Number.isInteger(n)
        ? Array.from({ length: n }, () => next(s.items)) : [];
    }
    case "object": return Object.fromEntries(strings(s.required).map(key => [key, next(obj(s.properties)[key])]));
    default: return null;
  }
}
