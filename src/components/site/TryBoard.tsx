"use client";

/**
 * A small working board: drag a card (or press it to move it one column on) and the answer to
 * "Where are we on this?" rewrites itself. Mouse and touch dragging come from dnd-kit; the press
 * works for keyboards and screen readers, which hear the new answer.
 */
import { useState } from "react";
import { DndContext, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { RotateCcw } from "lucide-react";
import { Avatar, PEOPLE, Ring, Tag, type TagKind, type Who } from "./mini/atoms";

const COLUMNS = [
  { name: "To Do", ring: "todo" },
  { name: "In Progress", ring: "prog" },
  { name: "Shipped", ring: "done" },
] as const;

const CARDS: { id: string; title: string; short: string; tag: TagKind; who: Who; start: number }[] = [
  { id: "WEB-41", title: "Pricing page copy", short: "the pricing copy", tag: "content", who: "AK", start: 0 },
  { id: "WEB-44", title: "Invite flow emails", short: "the invite emails", tag: "feat", who: "DV", start: 0 },
  { id: "WEB-38", title: "Checkout payment step", short: "the payment step", tag: "feat", who: "RS", start: 1 },
  { id: "WEB-36", title: "Test cards on Safari", short: "Safari card tests", tag: "bug", who: "MJ", start: 1 },
];
const START = Object.fromEntries(CARDS.map((c) => [c.id, c.start]));

const list = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

function answer(at: Record<string, number>) {
  const shipped = CARDS.filter((c) => at[c.id] === 2).length;
  if (shipped === CARDS.length) return { lead: "Everything is shipped.", rest: "Nobody had to ask for an update." };
  const doing = CARDS.filter((c) => at[c.id] === 1);
  return {
    lead: shipped === 0 ? "Nothing is shipped yet." : `${shipped} of ${CARDS.length} shipped.`,
    rest: doing.length ? `${list(doing.map((c) => `${PEOPLE[c.who].name} has ${c.short}`))}.` : "Nobody has started on the rest.",
  };
}

function Card({ card, col, onAdvance }: { card: (typeof CARDS)[number]; col: number; onAdvance: () => void }) {
  const { setNodeRef, listeners, transform, isDragging } = useDraggable({ id: card.id });
  const next = COLUMNS[(col + 1) % COLUMNS.length].name;
  return (
    <button
      ref={setNodeRef}
      type="button"
      className="site-bcard site-tb-card"
      data-dragging={isDragging || undefined}
      style={transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0) rotate(2deg)` } : undefined}
      aria-label={`${card.title}, ${PEOPLE[card.who].name}, in ${COLUMNS[col].name}. Move to ${next}`}
      onClick={onAdvance}
      {...listeners}
    >
      <span className="site-mono">{card.id}</span>
      <span className="site-tb-title">{card.title}</span>
      <span className="site-bcard-f">
        <Tag kind={card.tag} />
        <span className="site-avs">
          <Avatar who={card.who} />
        </span>
      </span>
    </button>
  );
}

function Column({ index, count, children }: { index: number; count: number; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: index });
  const c = COLUMNS[index];
  return (
    <div ref={setNodeRef} className="site-col" data-over={isOver || undefined}>
      <div className="site-col-h">
        <Ring kind={c.ring} />
        {c.name}
        <em>{count}</em>
      </div>
      {children}
    </div>
  );
}

export function TryBoard() {
  const [at, setAt] = useState<Record<string, number>>(START);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 160, tolerance: 8 } }),
  );
  const move = (id: string, col: number) => setAt((a) => ({ ...a, [id]: col }));
  const onDragEnd = ({ active, over }: DragEndEvent) => over && move(String(active.id), Number(over.id));
  const a = answer(at);
  const moved = CARDS.some((c) => at[c.id] !== c.start);

  return (
    <div className="site-tb">
      <p className="site-tb-answer" role="status">
        <b>{a.lead}</b> {a.rest}
      </p>
      <DndContext id="site-try-board" sensors={sensors} onDragEnd={onDragEnd}>
        <div className="site-tb-cols">
          {COLUMNS.map((c, i) => {
            const cards = CARDS.filter((card) => at[card.id] === i);
            return (
              <Column key={c.name} index={i} count={cards.length}>
                {cards.map((card) => (
                  <Card key={card.id} card={card} col={i} onAdvance={() => move(card.id, (i + 1) % COLUMNS.length)} />
                ))}
              </Column>
            );
          })}
        </div>
      </DndContext>
      <div className="site-tb-foot">
        <span>Drag a card, or press it to move it along.</span>
        <button type="button" className="site-tb-reset" disabled={!moved} onClick={() => setAt(START)}>
          <RotateCcw size={14} aria-hidden="true" />
          Start again
        </button>
      </div>
    </div>
  );
}
