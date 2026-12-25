import Link from "next/link";
import { EmptyState } from "@/components/ui";
import { buttonStyles } from "@/components/ui/styles";
import { toolLabel, type ToolKey } from "@/lib/tools";

/** What a tool's address shows to someone an admin turned it off for (Admin → Tools and access). */
export function ToolClosed({ tool }: { tool: ToolKey }) {
  return (
    <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
      <EmptyState
        sketch="search"
        title={`You don’t have access to ${toolLabel(tool)}`}
        description="An admin of your workspace chooses which tools each person has. Ask them if you need it."
        action={
          <Link href="/overview" className={buttonStyles("primary")}>
            Go to Overview
          </Link>
        }
      />
    </div>
  );
}
