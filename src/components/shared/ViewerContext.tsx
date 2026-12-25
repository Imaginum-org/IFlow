"use client";

import { createContext, useContext } from "react";
import { hasTool, type ToolKey } from "@/lib/tools";

export interface Viewer {
  /** Empty outside the (app) shell. */
  id: string;
  displayName: string;
  avatarColor: string;
  role: "ADMIN" | "MANAGER" | "MEMBER";
  /** IFlow staff. Only staff see IFlow's own infrastructure (deployments). */
  isPlatformAdmin: boolean;
  /** Tools an admin closed to this person (src/lib/tools.ts). */
  toolsOff: readonly ToolKey[];
}

const ViewerContext = createContext<Viewer>({ id: "", displayName: "", avatarColor: "#6B7280", role: "MEMBER", isPlatformAdmin: false, toolsOff: [] });

/** Who is signed in, for client components deep in the app shell. Set once by the (app) layout. */
export function ViewerProvider({ value, children }: { value: Viewer; children: React.ReactNode }) {
  return <ViewerContext.Provider value={value}>{children}</ViewerContext.Provider>;
}

export function useViewer(): Viewer {
  return useContext(ViewerContext);
}

/** Whether the signed-in person has a tool; links into one they don't have are left out. */
export function useHasTool(): (tool: ToolKey) => boolean {
  const viewer = useContext(ViewerContext);
  return (tool) => hasTool(viewer, tool);
}
