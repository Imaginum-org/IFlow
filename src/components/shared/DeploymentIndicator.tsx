"use client";

import { useState } from "react";
import { Popover, useCloseOverlay } from "@/components/ui";
import { Server, Loader2, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useVisibleInterval } from "./use-visible-interval";
import { getDeploymentStatuses, DeploymentHealth } from "@/server/actions/deployments.actions";

export function DeploymentIndicator() {
  const [health, setHealth] = useState<DeploymentHealth | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchHealth = async () => {
    setLoading(true);
    try {
      const data = await getDeploymentStatuses();
      setHealth(data);
    } catch (error) {
      console.error(error);
    }
    setLoading(false);
  };

  // Staff-only widget; polls every 30 s, and not at all while the tab is hidden.
  useVisibleInterval(fetchHealth, 30_000);


  const formatTimeAgo = (dateString?: string | null) => {
    if (!dateString) return "—";
    const time = new Date(dateString).getTime();
    if (Number.isNaN(time)) return "—";
    const diff = Date.now() - time;
    if (diff < 0) return "Just now";
    if (diff < 60000) return "Just now";
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
    return `${Math.floor(diff / 86400000)}d ago`;
  };

  const getStatusColor = (status?: string) => {
    switch (status) {
      case 'READY': return 'bg-emerald-500';
      case 'BUILDING': return 'bg-orange-500';
      case 'ERROR': return 'bg-red-500';
      default: return 'bg-zinc-500';
    }
  };

  const getStatusText = (status?: string) => {
    switch (status) {
      case 'READY': return 'Live';
      case 'BUILDING': return 'Building';
      case 'ERROR': return 'Failed';
      default: return 'Unknown';
    }
  };

  // Determine overall status for the top indicator
  let overallColor = 'bg-zinc-500';
  let isBuilding = false;
  // A service we could not reach is "unavailable", never silently "healthy".
  const unavailable = !!health && (!!health.errors || (health.configured && !health.frontend && !health.backend));
  if (health) {
    if (unavailable && health.frontend?.status !== 'ERROR' && health.backend?.status !== 'ERROR') {
      overallColor = 'bg-amber-500';
    } else if (health.frontend?.status === 'ERROR' || health.backend?.status === 'ERROR') {
      overallColor = 'bg-red-500';
    } else if (health.frontend?.status === 'BUILDING' || health.backend?.status === 'BUILDING') {
      overallColor = 'bg-orange-500';
      isBuilding = true;
    } else {
      overallColor = 'bg-emerald-500';
    }
  }

  return (
    <Popover
      label="System health"
      className="w-80 overflow-hidden flex flex-col"
      trigger={(props) => (
      <button
        {...props}
        className="relative px-2 h-8 flex items-center justify-center gap-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors group focus-visible:outline-none focus-visible:shadow-focus"
        aria-label="System health"
      >
        <Server size={14} strokeWidth={2} className={isBuilding ? "animate-pulse" : ""} />
        <span className="text-sm font-medium hidden xl:inline">
           {!health ? "Checking" : isBuilding ? "Building" : overallColor === 'bg-red-500' ? "Failing" : unavailable ? "Unavailable" : "Healthy"}
        </span>
        {health && (
          <span className={`w-2 h-2 rounded-full ${overallColor} ${isBuilding ? 'animate-pulse' : ''}`} />
        )}
      </button>
      )}
    >
          <div className="px-4 py-3 border-b border-surface-border flex items-center justify-between">
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
              System Health
              {loading && <Loader2 size={12} className="animate-spin text-muted-foreground" />}
            </h3>
            <button onClick={fetchHealth} className="text-muted-foreground hover:text-foreground" aria-label="Refresh">
              <RefreshCw size={14} />
            </button>
          </div>

          <div className="p-4 space-y-4">
            {!health?.configured && (
              <div className="bg-orange-500/10 border border-orange-500/20 text-warning text-xs p-3 rounded-xl">
                <strong>Demo Mode:</strong> Add VERCEL_TOKEN and RAILWAY_TOKEN to your .env to see your actual live deployments.
              </div>
            )}

            {/* Frontend */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className={`w-2.5 h-2.5 rounded-full ${getStatusColor(health?.frontend?.status)}`} />
                  <span className="text-sm font-bold text-foreground">Frontend (Vercel)</span>
                </div>
                <span className="text-2xs font-medium text-muted-foreground">
                  {health?.frontend ? formatTimeAgo(health.frontend.createdAt) : ''}
                </span>
              </div>
              <div className="bg-surface-base border border-surface-border rounded-xl p-3">
                <p className="text-xs font-medium text-foreground line-clamp-1">{health?.frontend?.commitMessage}</p>
                <div className="flex items-center justify-between mt-2">
                  <span className="text-2xs text-muted-foreground">{health?.frontend?.authorName}</span>
                  <div className="flex items-center gap-3">
                    <span className={`text-2xs font-bold uppercase ${getStatusColor(health?.frontend?.status).replace('bg-', 'text-')}`}>
                      {getStatusText(health?.frontend?.status)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Backend */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className={`w-2.5 h-2.5 rounded-full ${getStatusColor(health?.backend?.status)}`} />
                  <span className="text-sm font-bold text-foreground">Backend (Railway)</span>
                </div>
                <span className="text-2xs font-medium text-muted-foreground">
                  {health?.backend ? formatTimeAgo(health.backend.createdAt) : ''}
                </span>
              </div>
              <div className="bg-surface-base border border-surface-border rounded-xl p-3">
                <p className="text-xs font-medium text-foreground line-clamp-1">{health?.backend?.commitMessage}</p>
                <div className="flex items-center justify-between mt-2">
                  <span className="text-2xs text-muted-foreground">{health?.backend?.authorName}</span>
                  <div className="flex items-center gap-3">
                    <span className={`text-2xs font-bold uppercase ${getStatusColor(health?.backend?.status).replace('bg-', 'text-')}`}>
                      {getStatusText(health?.backend?.status)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="p-2 bg-surface-base border-t border-surface-border">
            <CloseLink
              href="/deployments"
              className="block w-full text-center py-2 text-xs font-bold text-muted-foreground hover:text-foreground transition-colors"
            >
              View all deployments
            </CloseLink>
          </div>
    </Popover>
  );
}

/** A link that also closes the popover it sits in. */
function CloseLink(props: React.ComponentProps<typeof Link>) {
  const close = useCloseOverlay();
  return <Link {...props} onClick={() => close(false)} />;
}
