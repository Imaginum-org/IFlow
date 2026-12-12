/**
 * Links between issues, as people read them. One row is stored per pair and type
 * (TicketLink: fromId, type, toId); each end reads it its own way:
 *   BLOCKS      from "blocks" to,          to "is blocked by" from
 *   DUPLICATES  from "duplicates" to,      to "is duplicated by" from
 *   RELATES     both "relate to" each other (stored with the smaller id first)
 * Pure functions, safe in the browser.
 */
export const LINK_KINDS = ["BLOCKS", "BLOCKED_BY", "RELATES", "DUPLICATES", "DUPLICATED_BY"] as const;
export type LinkKind = (typeof LINK_KINDS)[number];
export type StoredLinkType = "BLOCKS" | "RELATES" | "DUPLICATES";

export const LINK_KIND_LABEL: Record<LinkKind, string> = {
  BLOCKS: "blocks",
  BLOCKED_BY: "is blocked by",
  RELATES: "relates to",
  DUPLICATES: "duplicates",
  DUPLICATED_BY: "is duplicated by",
};

/** The row to store for "`self` <kind> `other`". */
export function storedLink(kind: LinkKind, selfId: string, otherId: string): { type: StoredLinkType; fromId: string; toId: string } {
  switch (kind) {
    case "BLOCKS":
      return { type: "BLOCKS", fromId: selfId, toId: otherId };
    case "BLOCKED_BY":
      return { type: "BLOCKS", fromId: otherId, toId: selfId };
    case "DUPLICATES":
      return { type: "DUPLICATES", fromId: selfId, toId: otherId };
    case "DUPLICATED_BY":
      return { type: "DUPLICATES", fromId: otherId, toId: selfId };
    case "RELATES":
      return selfId < otherId ? { type: "RELATES", fromId: selfId, toId: otherId } : { type: "RELATES", fromId: otherId, toId: selfId };
  }
}

/** How a stored row reads from `selfId`'s side, and which issue is the other end. */
export function linkFromSide(link: { type: StoredLinkType; fromId: string; toId: string }, selfId: string): { kind: LinkKind; otherId: string } {
  const outgoing = link.fromId === selfId;
  const otherId = outgoing ? link.toId : link.fromId;
  if (link.type === "RELATES") return { kind: "RELATES", otherId };
  if (link.type === "BLOCKS") return { kind: outgoing ? "BLOCKS" : "BLOCKED_BY", otherId };
  return { kind: outgoing ? "DUPLICATES" : "DUPLICATED_BY", otherId };
}

/** Display order of the groups in the issue panel. */
export const LINK_KIND_ORDER: readonly LinkKind[] = ["BLOCKED_BY", "BLOCKS", "DUPLICATES", "DUPLICATED_BY", "RELATES"];
