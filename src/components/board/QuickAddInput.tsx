"use client";

import { useState, useRef, useEffect } from "react";
import { createTicket } from "@/server/actions/ticket.actions";
import { useUIStore } from "@/stores/ui.store";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

interface QuickAddInputProps {
  boardId: string;
  columnId: string;
  onClose: () => void;
}

export function QuickAddInput({ boardId, columnId, onClose }: QuickAddInputProps) {
  const [title, setTitle] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const { setOpenTicketId } = useUIStore();
  const router = useRouter();

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const submit = async () => {
    if (!title.trim() || isSubmitting) return;
    setIsSubmitting(true);

    const result = await createTicket({
      boardId,
      columnId,
      title: title.trim(),
      // On a Scrum board the running sprint (it is what the board shows); ignored elsewhere.
      sprintId: "active",
    });

    if (result.success) {
      toast.success(`${result.data.key} created`);
      router.refresh();
      setOpenTicketId(result.data.id);
      onClose();
    } else {
      toast.error(result.error || "Couldn't create the issue");
      setIsSubmitting(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      submit();
    }
    if (e.key === "Escape") {
      onClose();
    }
  };

  return (
    <div className="shrink-0 rounded-lg px-3 py-2.5 bg-surface-elevated border border-primary/50 shadow-ring">
      <input
        ref={inputRef}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={() => {
          if (!title.trim()) onClose();
        }}
        placeholder="Issue title — Enter to create, Esc to cancel"
        className="w-full bg-transparent text-sm text-foreground placeholder:text-tertiary outline-none"
        disabled={isSubmitting}
        aria-label="New issue title"
      />
      {isSubmitting && (
        <div className="flex justify-end mt-1">
          <Loader2 size={12} className="animate-spin text-muted-foreground" />
        </div>
      )}
    </div>
  );
}
