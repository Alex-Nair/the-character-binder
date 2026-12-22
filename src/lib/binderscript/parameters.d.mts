export type Parameter = {
  name: string;
  type: "string" | "number" | "boolean" | "list";
  line: number;
};
export function parameters(source: string): {
  params: Parameter[];
  body: string;
  error?: string;
};
