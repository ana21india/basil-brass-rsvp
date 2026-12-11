/**
 * Is this inbound mail allowed to count as the guest's answer?
 * A real event: only when From equals the address on the guest sheet. The app's own mailbox is accepted
 * only for TEST events (those never send real mail), so the Test lab can reply "as" a guest.
 */
export function senderAllowed(o: { from: string; guestEmail: string; ownAddress: string; eventId: string }): boolean {
  const norm = (s: string) => s.trim().toLowerCase();
  const from = norm(o.from);
  if (from !== "" && from === norm(o.guestEmail)) return true;
  return o.eventId.startsWith("TEST-") && from !== "" && from === norm(o.ownAddress);
}
