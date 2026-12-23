"use client";

import { PageHeader } from "@/components/ui/PageHeader";
import { useState, useEffect, useCallback, useRef } from "react";
import { Search, ExternalLink, Star, GitFork, AlertCircle, Eye, Clock, GitCommit, Github, Info, ChevronRight, ArrowRight, Users, Code2, Activity, RefreshCw } from "lucide-react";
import { motion, AnimatePresence, MotionConfig } from "framer-motion";
import { RelativeTime } from "@/components/shared";
import { AreaChart, Area, XAxis, YAxis, Tooltip as RechartsTooltip, ResponsiveContainer, PieChart, Pie, Cell, CartesianGrid } from "recharts";
import { Button, EmptyState, ErrorState, IconButton } from "@/components/ui";

import { updateGithubRepo } from "@/server/actions/project.actions";
import { getGithubOverview } from "@/server/actions/github.actions";
import type { GithubErrorCode, GithubOverview } from "@/lib/github";
import { toast } from "sonner";

interface GithubTrackerProps {
  projectId: string;
  initialRepo: string;
  isAdmin: boolean;
}

type LoadError = { code?: GithubErrorCode; message: string };

const COLORS = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--series-4)", "var(--series-5)"];

/** Poll every 10 minutes; the server caches each repo for 5, so this never adds GitHub load. */
const POLL_MS = 600_000;

/** What each failure means for the person looking at the page, and what they can do about it. */
function errorCopy(err: LoadError, isAdmin: boolean): { title: string; description: string; retry: boolean } {
  switch (err.code) {
    case "not_configured":
      return {
        title: "No repository set",
        description: isAdmin
          ? "Paste a public GitHub repository URL above to show its activity here."
          : "An admin hasn't connected a GitHub repository to this project yet.",
        retry: false,
      };
    case "not_found":
      return {
        title: "Repository not found or not public",
        description: isAdmin
          ? "Check the owner and name above. Only public repositories can be shown."
          : "Ask an admin to check the repository set for this project. Only public repositories can be shown.",
        retry: false,
      };
    case "rate_limited":
      return { title: "Too many refreshes", description: "Wait a minute, then try again.", retry: true };
    case "unavailable":
      return {
        title: "GitHub isn't responding",
        description: "GitHub data couldn't be loaded right now. Try again in a few minutes.",
        retry: true,
      };
    default:
      return { title: "Couldn't load GitHub data", description: err.message, retry: true };
  }
}

/** "2026-11-30" (a UTC week start) as "Nov 30". */
function weekLabel(weekStart: string): string {
  const d = new Date(`${weekStart}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return weekStart;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
}

export function GithubTracker({ projectId, initialRepo, isAdmin }: GithubTrackerProps) {
  const [url, setUrl] = useState(initialRepo ? `https://github.com/${initialRepo}` : "");
  const [repoPath, setRepoPath] = useState(initialRepo);
  const [overview, setOverview] = useState<GithubOverview | null>(null);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<LoadError | null>(null);
  const [formError, setFormError] = useState("");
  const requestId = useRef(0);

  useEffect(() => {
    setRepoPath(initialRepo);
    setUrl(initialRepo ? `https://github.com/${initialRepo}` : "");
    if (!initialRepo) {
      setOverview(null);
      setError(null);
    }
  }, [initialRepo]);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    try {
      const res = await getGithubOverview({ projectId });
      if (id !== requestId.current) return; // a newer request (or unmount) superseded this one
      if (res.success) {
        setOverview(res.data);
        setError(null);
      } else {
        // A missing or private repo must not keep showing the old copy; a
        // transient failure keeps whatever is already on screen.
        if (res.code === "not_found" || res.code === "not_configured") setOverview(null);
        setError({ code: res.code, message: res.error });
      }
    } catch {
      if (id === requestId.current) setError({ code: "unavailable", message: "Couldn't load GitHub data" });
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    if (!repoPath) return;
    setOverview(null);
    setError(null);
    load();
    const interval = setInterval(load, POLL_MS);
    return () => {
      requestId.current++; // drop any in-flight answer for the old repo
      clearInterval(interval);
    };
  }, [repoPath, load]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = url.trim();
    if (!raw) return;

    let path: string | null = null;
    try {
      if (raw.includes("github.com/")) {
        const parts = new URL(raw.startsWith("http") ? raw : `https://${raw}`).pathname.split("/").filter(Boolean);
        if (parts.length >= 2) path = `${parts[0]}/${parts[1].replace(/\.git$/, "")}`;
      } else if (raw.split("/").length === 2) {
        path = raw;
      }
    } catch {
      path = null;
    }
    if (!path) {
      setFormError("Enter a GitHub repository URL like https://github.com/facebook/react, or owner/name.");
      return;
    }

    setFormError("");
    setSaving(true);
    try {
      const result = await updateGithubRepo(projectId, path);
      if (result.success) {
        toast.success("Repository saved for everyone in this project");
        const saved = result.data.githubRepo ?? "";
        if (saved === repoPath) load();
        else setRepoPath(saved);
      } else {
        setFormError(result.error);
      }
    } catch {
      setFormError("Couldn't save the repository. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const repoData = overview?.repo ?? null;
  const commits = overview?.commits ?? [];
  const contributors = overview?.contributors ?? [];
  const languages = (overview?.languages ?? []).map((l, i) => ({ name: l.name, value: l.percent, color: COLORS[i % COLORS.length] }));
  const activity = overview?.weeklyCommits?.map((w) => ({ name: weekLabel(w.weekStart), commits: w.commits })) ?? null;
  const copy = error ? errorCopy(error, isAdmin) : null;

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-surface-elevated border border-surface-border p-3 rounded-lg shadow-pop">
          <p className="text-muted-foreground text-xs mb-1">Week of {label}</p>
          <p className="text-foreground font-semibold text-sm">
            {payload[0].value} <span className="font-normal text-muted-foreground">commits</span>
          </p>
        </div>
      );
    }
    return null;
  };

  return (
    <MotionConfig reducedMotion="user">
    <div className="flex-1 overflow-y-auto custom-scrollbar px-4 sm:px-6 lg:px-10 py-6 animate-fade-in">
      <div className="max-w-6xl mx-auto space-y-8">
        
        <PageHeader sketch={initialRepo ? "branch" : undefined} title="GitHub Tracker" description="Live numbers and commits from any public repository." />

        <div>
          {isAdmin ? (
            <div className="bg-surface-elevated border border-surface-border rounded-xl p-4 shadow-card mb-6 relative">
              <form onSubmit={handleSubmit} className="relative z-10 flex flex-col sm:flex-row items-stretch sm:items-center gap-4">
                <div className="relative flex-1">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-muted-foreground">
                    <Github size={20} />
                  </div>
                  <input
                    type="text"
                    value={url}
                    onChange={(e) => { setUrl(e.target.value); setFormError(""); }}
                    placeholder="https://github.com/facebook/react"
                    aria-label="GitHub repository URL"
                    aria-invalid={!!formError}
                    aria-describedby={formError ? "github-repo-error" : "github-repo-hint"}
                    className="w-full bg-surface-base border border-surface-border rounded-lg h-10 pl-10 pr-3 text-sm text-foreground placeholder-muted-foreground focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all"
                  />
                </div>
                <button 
                  type="submit" 
                  disabled={saving || !url.trim()}
                  className="bg-primary text-primary-foreground text-sm font-medium px-4 h-10 rounded-lg shadow-btn hover:brightness-110 transition-colors disabled:opacity-50 whitespace-nowrap"
                >
                  {saving ? "Saving…" : "Track repository"}
                </button>
              </form>
              {formError ? (
                <p id="github-repo-error" role="alert" className="mt-3 text-sm text-red-500 relative z-10">{formError}</p>
              ) : (
                <div id="github-repo-hint" className="mt-4 flex items-center gap-2 text-muted-foreground text-xs relative z-10">
                  <Info size={14} />
                  <span>Paste a public GitHub repository URL. Everyone in this project sees the same repository.</span>
                </div>
              )}
            </div>
          ) : (
            !initialRepo && (
              <EmptyState
                sketch="search"
                title="No repository connected"
                description="An admin hasn't connected a GitHub repository to this project yet."
              />
            )
          )}
        </div>

        {/* Admin, nothing tracked yet: same message the server's not_configured gives */}
        {isAdmin && !repoPath && !overview && (
          <EmptyState
            sketch="branch"
            title="No repository set"
            description="Paste a public GitHub repository URL above to show its activity here."
          />
        )}

        {/* Failure with nothing to show: say what happened and what to do */}
        {copy && !overview && (
          copy.retry ? (
            <ErrorState
              title={copy.title}
              description={copy.description}
              action={
                <Button variant="secondary" size="sm" onClick={load} disabled={loading}>
                  <RefreshCw size={14} className={loading ? "animate-spin" : undefined} />
                  Try again
                </Button>
              }
            />
          ) : (
            <EmptyState sketch="branch" title={copy.title} description={copy.description} />
          )
        )}

        {/* Dashboard UI Skeleton */}
        {loading && !overview && !error && (
          <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Loading repository">
            <div className="h-32 bg-surface-elevated border border-surface-border rounded-xl" />
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => <div key={i} className="h-32 bg-surface-elevated border border-surface-border rounded-xl" />)}
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 h-96 bg-surface-elevated border border-surface-border rounded-xl" />
              <div className="h-96 bg-surface-elevated border border-surface-border rounded-xl" />
            </div>
          </div>
        )}

        <AnimatePresence mode="wait">
          {repoData && overview && (
            <motion.div 
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-6"
            >
              {/* A refresh failed but an earlier copy is on screen */}
              {copy && (
                <div role="status" className="flex items-center justify-between gap-3 rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-4 py-2.5 text-sm">
                  <span className="text-foreground/80">
                    {copy.title}. Showing data from <RelativeTime date={new Date(overview.fetchedAt)} />.
                  </span>
                  {copy.retry && (
                    <Button variant="ghost" size="sm" onClick={load} disabled={loading}>Try again</Button>
                  )}
                </div>
              )}

              {/* Repo Title & Meta */}
              <div className="relative border border-surface-border bg-surface-elevated rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-6 shadow-md">
                <div className="flex items-center gap-5 z-10 min-w-0">
                  <div className="w-11 h-11 rounded-lg flex items-center justify-center flex-shrink-0 border border-surface-border">
                    <Github size={22} className="text-foreground" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-3 mb-1">
                      <h2 className="page-title truncate">{repoData.fullName}</h2>
                      <a href={repoData.htmlUrl} target="_blank" rel="noopener noreferrer" aria-label={`Open ${repoData.fullName} on GitHub`} className="text-muted-foreground hover:text-foreground transition-colors">
                        <ExternalLink size={16} />
                      </a>
                    </div>
                    <p className="text-base text-muted-foreground mb-3">{repoData.description || "No description provided."}</p>
                    <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                      {repoData.language && (
                        <>
                          <div className="flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-full bg-primary"></span>
                            <span className="font-medium text-foreground/80">{repoData.language}</span>
                          </div>
                          <span className="text-tertiary">•</span>
                        </>
                      )}
                      {repoData.pushedAt && (
                        <>
                          <div className="flex items-center gap-1.5 font-medium text-foreground/80">
                            <Clock size={14} />
                            Last push <RelativeTime date={new Date(repoData.pushedAt)} />
                          </div>
                          <span className="text-tertiary">•</span>
                        </>
                      )}
                      <span className="text-xs">
                        Checked <RelativeTime date={new Date(overview.fetchedAt)} />
                      </span>
                    </div>
                  </div>
                </div>
                
                <div className="z-10 flex items-center gap-2">
                  <IconButton label="Refresh GitHub data" onClick={load} disabled={loading} className="h-10 w-10">
                    <RefreshCw size={16} className={loading ? "animate-spin" : undefined} />
                  </IconButton>
                  <a href={`${repoData.htmlUrl}/stargazers`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 px-4 py-2.5 bg-surface-base hover:bg-foreground/[0.06] border border-surface-border rounded-xl text-foreground text-sm font-semibold transition-colors">
                    <Star size={16} className="text-yellow-500 fill-yellow-500/20" />
                    Star repository
                  </a>
                </div>
                
              </div>

              {/* Stats Grid */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden rounded-xl border border-surface-border bg-surface-border shadow-card">
                <StatCard icon={Star} label="Stars" value={repoData.stars.toLocaleString()} color="text-yellow-500" />
                <StatCard icon={GitFork} label="Forks" value={repoData.forks.toLocaleString()} color="text-emerald-500" />
                <StatCard icon={AlertCircle} label="Open issues" value={repoData.openIssues.toLocaleString()} color="text-rose-500" />
                <StatCard icon={Eye} label="Watchers" value={repoData.watchers.toLocaleString()} color="text-primary" />
              </div>

              {/* Charts & Details Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                
                {/* Commit Activity Chart */}
                <div className="lg:col-span-2 bg-surface-elevated border border-surface-border rounded-xl p-6 shadow-sm flex flex-col relative overflow-hidden">
                  <div className="flex items-center justify-between mb-8 relative z-10">
                    <h3 className="text-lg font-semibold tracking-tight text-foreground flex items-center gap-2">
                      <Activity size={20} className="text-primary" />
                      Commit activity
                    </h3>
                    <div className="text-xs font-medium px-3 py-1 bg-surface-base rounded-full text-muted-foreground border border-surface-border">
                      Last 12 weeks
                    </div>
                  </div>
                  
                  {activity && activity.length > 0 ? (
                    <div className="flex-1 min-h-[250px] relative z-10">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={activity} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                          <defs>
                            <linearGradient id="colorCommits" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.3}/>
                              <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0}/>
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--foreground) / 0.06)" />
                          <XAxis dataKey="name" stroke="hsl(var(--muted-foreground))" fontSize={12} tickLine={false} axisLine={false} dy={10} />
                          <YAxis stroke="hsl(var(--muted-foreground))" fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
                          <RechartsTooltip content={<CustomTooltip />} />
                          <Area type="monotone" dataKey="commits" stroke="hsl(var(--primary))" strokeWidth={3} fillOpacity={1} fill="url(#colorCommits)" activeDot={{ r: 6, fill: 'hsl(var(--primary))', stroke: 'hsl(var(--surface-elevated))', strokeWidth: 2 }} />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <div className="flex-1 min-h-[250px] flex items-center justify-center text-center text-sm text-muted-foreground px-6">
                      GitHub is still counting this repository&apos;s commits. Check back in a few minutes.
                    </div>
                  )}
                </div>

                {/* Languages Pie Chart */}
                <div className="bg-surface-elevated border border-surface-border rounded-xl p-6 shadow-sm flex flex-col">
                  <h3 className="text-lg font-semibold tracking-tight text-foreground mb-6 flex items-center gap-2">
                    <Code2 size={20} className="text-[#10B981]" />
                    Languages
                  </h3>
                  
                  {languages.length > 0 ? (
                    <div className="flex flex-col items-center justify-center flex-1">
                      <div className="h-[180px] w-full mb-4" aria-hidden="true">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={languages}
                              cx="50%"
                              cy="50%"
                              innerRadius={60}
                              outerRadius={80}
                              paddingAngle={5}
                              dataKey="value"
                              stroke="none"
                            >
                              {languages.map((entry, index) => (
                                <Cell key={`cell-${index}`} fill={entry.color} />
                              ))}
                            </Pie>
                            <RechartsTooltip 
                              content={({ active, payload }) => {
                                if (active && payload && payload.length) {
                                  return (
                                    <div className="bg-surface-elevated border border-surface-border p-2 rounded-lg shadow-pop text-xs font-semibold text-foreground">
                                      {payload[0].name}: {payload[0].value}%
                                    </div>
                                  );
                                }
                                return null;
                              }}
                            />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="w-full space-y-3">
                        {languages.map(lang => (
                          <div key={lang.name} className="flex items-center justify-between text-sm">
                            <div className="flex items-center gap-2">
                              <span className="w-3 h-3 rounded-full" style={{ backgroundColor: lang.color }} />
                              <span className="text-foreground font-medium">{lang.name}</span>
                            </div>
                            <span className="text-muted-foreground font-semibold tabular-nums">{lang.value}%</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="flex-1 flex items-center justify-center text-sm text-muted-foreground">
                      No language data yet.
                    </div>
                  )}
                </div>

                {/* Top Contributors */}
                <div className="bg-surface-elevated border border-surface-border rounded-xl p-6 shadow-sm">
                  <h3 className="text-lg font-semibold tracking-tight text-foreground mb-6 flex items-center gap-2">
                    <Users size={20} className="text-[#F59E0B]" />
                    Top contributors
                  </h3>
                  <div className="space-y-4">
                    {contributors.map((contributor) => (
                      <a 
                        key={contributor.login} 
                        href={contributor.htmlUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-4 group hover:bg-surface-hover p-2 -mx-2 rounded-xl transition-colors"
                      >
                        {contributor.avatarUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img 
                            src={contributor.avatarUrl} 
                            alt=""
                            loading="lazy"
                            className="w-10 h-10 rounded-full border border-surface-border group-hover:border-[#F59E0B]/50 transition-colors"
                          />
                        ) : (
                          <span aria-hidden="true" className="w-10 h-10 rounded-full border border-surface-border bg-surface-base flex items-center justify-center text-sm font-semibold text-muted-foreground">
                            {contributor.login.slice(0, 2).toUpperCase()}
                          </span>
                        )}
                        <div className="flex-1 min-w-0">
                          <h4 className="text-sm font-semibold text-foreground group-hover:text-[#F59E0B] transition-colors line-clamp-1">{contributor.login}</h4>
                          <p className="text-xs text-muted-foreground">{contributor.contributions.toLocaleString()} contributions</p>
                        </div>
                        <ChevronRight size={16} className="text-tertiary" />
                      </a>
                    ))}
                    {contributors.length === 0 && (
                      <div className="text-sm text-muted-foreground text-center py-4">No contributors found.</div>
                    )}
                  </div>
                </div>

                {/* Recent Commits */}
                <div className="lg:col-span-2 bg-surface-elevated border border-surface-border rounded-xl p-6 shadow-sm">
                  <h3 className="text-lg font-semibold tracking-tight text-foreground mb-6 flex items-center gap-2">
                    <GitCommit size={20} className="text-[#EC4899]" />
                    Recent commits
                  </h3>
                  <div className="space-y-0">
                    {commits.map((c, idx) => {
                      const authorInitials = c.authorName
                        .split(" ")
                        .filter(Boolean)
                        .map(n => n[0])
                        .join("")
                        .substring(0, 2)
                        .toUpperCase();
                        
                      // Text colour per fill keeps initials at AA (white fails on emerald and amber).
                      const avatarColors = ["bg-[#7C3AED] text-white", "bg-[#2563EB] text-white", "bg-[#10B981] text-black", "bg-[#F59E0B] text-black", "bg-[#E11D48] text-white"];
                      const avatarColor = avatarColors[idx % avatarColors.length];

                      return (
                        <div key={c.sha || idx} className={`group flex items-center gap-4 py-4 ${idx !== commits.length - 1 ? 'border-b border-surface-border' : ''}`}>
                          <div aria-hidden="true" className={`w-10 h-10 rounded-full flex items-center justify-center font-semibold text-sm flex-shrink-0 shadow-inner ${avatarColor}`}>
                            {authorInitials || "?"}
                          </div>
                          
                          <div className="min-w-0 flex-1">
                            <a 
                              href={c.htmlUrl} 
                              target="_blank" 
                              rel="noopener noreferrer"
                              className="text-base text-foreground font-medium hover:underline underline-offset-2 decoration-foreground/30 line-clamp-1 block mb-1"
                            >
                              {c.message || "(no commit message)"}
                            </a>
                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                              <span className="font-medium text-foreground/80">{c.authorName}</span>
                              {c.date && (
                                <>
                                  <span>•</span>
                                  <RelativeTime date={new Date(c.date)} />
                                </>
                              )}
                            </div>
                          </div>
                          
                          <a href={c.htmlUrl} target="_blank" rel="noopener noreferrer" tabIndex={-1} aria-hidden="true" className="opacity-0 group-hover:opacity-100 p-2 hover:bg-foreground/[0.06] rounded-lg transition-all hidden sm:block">
                            <ExternalLink size={16} className="text-muted-foreground" />
                          </a>
                        </div>
                      );
                    })}
                    {commits.length === 0 && (
                      <div className="text-sm text-muted-foreground text-center py-4">No commits found.</div>
                    )}
                  </div>
                  
                  <div className="mt-6 pt-4 border-t border-surface-border flex justify-center">
                    <a 
                      href={`${repoData.htmlUrl}/commits`} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2 bg-surface-base hover:bg-foreground/[0.06] rounded-full text-foreground text-sm font-medium transition-colors"
                    >
                      View all commits on GitHub <ArrowRight size={14} />
                    </a>
                  </div>
                </div>

              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
    </MotionConfig>
  );
}

function StatCard({ icon: Icon, label, value, color }: { icon: React.ElementType; label: string; value: string; color: string }) {
  return (
    <div className="bg-surface-elevated px-5 py-4">
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <Icon size={13} className={color} />
        {label}
      </p>
      <p className="text-[26px] leading-none font-semibold tracking-[-0.02em] text-foreground tabular-nums mt-2.5">{value}</p>
    </div>
  );
}
