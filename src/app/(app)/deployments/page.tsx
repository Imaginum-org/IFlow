import { Metadata } from "next";
import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { DeploymentsClient } from "./DeploymentsClient";

export const metadata: Metadata = {
  title: "Deployments — IFlow",
  description: "Live system health and deployment history.",
};

/** IFlow's own deployment status: IFlow staff only (BE-10); everyone else gets a 404. */
export default async function DeploymentsPage() {
  const session = await auth();
  if (!session?.user?.isPlatformAdmin) notFound();
  return (
    <div className="h-full w-full flex flex-col">
      <div className="flex-1 overflow-y-auto custom-scrollbar">
        <DeploymentsClient />
      </div>
    </div>
  );
}
