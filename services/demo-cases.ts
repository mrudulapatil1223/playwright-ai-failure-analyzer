export const faultCases = [
  ["D01", "Changed locator", "Locator failure"],
  ["D02", "Missing UI element", "Locator failure"],
  ["D03", "Incorrect assertion", "Assertion failure"],
  ["D04", "HTTP 401", "Authentication failure"],
  ["D05", "HTTP 403", "Authentication failure"],
  ["D06", "HTTP 404", "API failure"],
  ["D07", "HTTP 429", "API failure"],
  ["D08", "HTTP 500", "API failure"],
  ["D09", "Navigation timeout", "Navigation failure"],
  ["D10", "Slow response", "Timeout"],
  ["D11", "Network interruption", "Network failure"],
  ["D12", "Invalid API response schema", "API failure"],
] as const;
