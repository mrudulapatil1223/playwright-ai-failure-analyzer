export function sanitize(value: string, limit = 6000): string {
  let clean = value.replace(
    new RegExp(String.fromCharCode(27) + "\\[[0-9;]*m", "g"),
    "",
  );
  const secret = process.env.OPENAI_API_KEY;
  if (secret) clean = clean.split(secret).join("[redacted]");
  return clean
    .replace(/\b(?:Bearer|Basic)\s+[\w+/.=~-]+/gi, "[redacted]")
    .replace(
      /((?:set-cookie|cookie|authorization)\s*:\s*)[^\r\n]+/gi,
      "$1[redacted]",
    )
    .replace(
      /(["']?\b(?:password|passwd|secret|authorization|cookie|set-cookie|api[_-]?key|access[_-]?token|refresh[_-]?token|token|client[_-]?secret)\b["']?\s*[:=]\s*)(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s,;&}]+)/gi,
      "$1[redacted]",
    )
    .replace(/\bhttps?:\/\/[^\s<>"']+/gi, (url) => {
      try {
        return new URL(url).origin + "/[path removed]";
      } catch {
        return "[url removed]";
      }
    })
    .replace(/\bsk-[\w-]{8,}/g, "[redacted]")
    .replace(/[A-Za-z]:\\(?:[^\\\r\n:]+\\)+/g, "[local path]/")
    .slice(0, limit);
}
export function networkTarget(value: string): string {
  try {
    return new URL(value).origin;
  } catch {
    return "[unavailable]";
  }
}
