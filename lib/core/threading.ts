/**
 * Mail headers that put a follow-up in the same Gmail conversation as the email before it.
 * `prevIds` are the Message-IDs of the earlier emails to this guest, oldest first.
 */
export function threadHeaders(prevIds: string[]): { inReplyTo?: string; references?: string } {
  const ids = prevIds.filter(Boolean);
  if (!ids.length) return {};
  return { inReplyTo: ids[ids.length - 1], references: ids.slice(-20).join(" ") };
}
