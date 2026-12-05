export type Filter = {
  column: string;
  op: "eq" | "neq" | "in" | "is" | "gte" | "lte" | "gt" | "lt" | "not.is";
  value: unknown;
};
export interface Query {
  table: string;
  operation: "select" | "insert" | "update" | "delete" | "upsert";
  columns: string;
  filters: Filter[];
  or?: string;
  order: { column: string; ascending: boolean }[];
  offset: number;
  limit: number;
  values?: Record<string, unknown> | Record<string, unknown>[];
  conflict?: string;
}

export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}
