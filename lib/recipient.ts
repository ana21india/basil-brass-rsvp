// All demo/test addresses derive from MOCK_RECIPIENT, so your personal address
// never has to be written into the repository.
function base(): { local: string; domain: string } {
  const m = (process.env.MOCK_RECIPIENT || "guest@example.com").trim();
  const at = m.lastIndexOf("@");
  const local = m.slice(0, at).split("+")[0];
  return { local, domain: m.slice(at + 1) };
}
/** Host address: the plain mock recipient. */
export const hostEmail = () => {
  const b = base();
  return `${b.local}@${b.domain}`;
};
/** Guest address: plus-addressed so every guest is unique but lands in the same inbox. */
export const guestEmail = (tag: string) => {
  const b = base();
  return `${b.local}+${tag.toLowerCase().replace(/[^a-z0-9]/g, "")}@${b.domain}`;
};

/** Hidden reply address for one guest: replies to it land in your own inbox and are read by the agent. */
export const replyAddress = (token: string) => {
  const b = base();
  return `${b.local}+rsvp${token}@${b.domain}`;
};
