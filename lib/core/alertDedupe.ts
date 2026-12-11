/**
 * One open host decision per guest and type. A repeat of the same request changes nothing;
 * a changed request updates the open decision in place and the host is emailed again.
 */
export function planHostAlert(open: { key: string | null } | null, key: string): "create" | "update" | "skip" {
  if (!open) return "create";
  return open.key === key ? "skip" : "update";
}
