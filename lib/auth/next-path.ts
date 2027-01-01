// Where to go after logging in, from "/login?next=...". Anyone can type that into a link,
// so only a path on our own site is accepted. "//evil.com" and "/\\evil.com" would leave it.
export function safeNextPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return /^\/(?![/\\])[\w\-./?=&%]*$/.test(value) ? value : null;
}
