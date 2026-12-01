import { z } from "zod";
export const categories = [
  "Locator failure",
  "Assertion failure",
  "Navigation failure",
  "Authentication failure",
  "API failure",
  "Database failure",
  "Environment failure",
  "Network failure",
  "Timeout",
  "Potential flaky test",
  "Possible application defect",
  "Unknown failure",
] as const;
const line = z.string().trim().min(1).max(1500);
export const analysisSchema = z.strictObject({
  category: z.enum(categories),
  rootCause: line,
  supportingEvidence: z.array(line).max(8),
  steps: z.array(line).min(1).max(8),
  codeChange: line.nullable(),
  confidence: z.number().min(0).max(1),
  missingEvidence: z.array(line).max(8),
  manualInvestigation: z.boolean(),
});
export type Analysis = z.infer<typeof analysisSchema>;
export type Category = Analysis["category"];
export type Evidence = {
  error: string;
  stack: string;
  console: string[];
  network: {
    method: string;
    target: string;
    status?: number;
    failed?: boolean;
  }[];
  artifacts: { name: "screenshot" | "trace"; path: string }[];
};
