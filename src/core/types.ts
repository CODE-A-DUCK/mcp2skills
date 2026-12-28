export interface Mirror {
  name: string;
  type: "string" | "integer" | "boolean";
  path: string[];
}

export interface ToolSpec {
  name: string;
  group: string;
  summary: string;
  destructive: boolean;
  readOnly: boolean;
  schema: Record<string, unknown>;
  required: string[];
  mirrors: Mirror[];
}

export interface Catalog {
  tools: ToolSpec[];
  inputBytes: number;
}

export interface Filters {
  allow?: string[];
  deny?: string[];
  selected?: string[];
  noDestructive?: boolean;
  readOnly?: boolean;
}

export interface Options extends Filters {
  name?: string;
  budget?: number;
  referenceBudget?: number;
  maxOutput?: number;
}

export interface Compilation {
  files: Record<string, string>;
  stats: {
    warnings: string[];
    tools: number;
    total: number;
    inputBytes: number;
    skillBytes: number;
    budget: number;
    groups: { path: string; bytes: number; tools: number; via?: string; withSkillBytes: number }[];
    referenceBytes: number;
    runnerBytes: number;
  };
}
