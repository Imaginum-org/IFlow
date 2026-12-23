"use client";

import { Mark } from "@/components/sketch";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, Check, Hash, Lock, LogOut, Search, UserMinus, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { Avatar } from "@/components/shared/Avatar";
import { Button, Dialog, Field, Input, Select, Spinner, Textarea, useConfirm } from "@/components/ui";
import { channelNameProblem, MAX_DM_PEOPLE, MAX_TOPIC_LENGTH, normalizeChannelName } from "@/lib/chat/rules";
import type { ChatChannelDetail, ChatUser } from "@/lib/chat/types";
import {
  addChannelMembers,
  browseChannels,
  createChannel,
  getChannelDetails,
  joinChannel,
  leaveChannel,
  openDirectMessage,
  removeChannelMember,
  setChannelArchived,
  updateChannel,
} from "@/server/actions/chat.actions";
import { cn } from "@/lib/utils";

/** Pick people from a searchable list; picked ones show as removable chips. */
function PeoplePicker({
  people,
  picked,
  onChange,
  max,
  exclude = [],
  label,
}: {
  people: ChatUser[];
  picked: string[];
  onChange: (ids: string[]) => void;
  max?: number;
  exclude?: string[];
  label: string;
}) {
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return people
      .filter((p) => !exclude.includes(p.id))
      .filter((p) => !s || p.displayName.toLowerCase().includes(s) || (p.username ?? "").toLowerCase().includes(s))
      .slice(0, 50);
  }, [people, q, exclude]);
  const full = max !== undefined && picked.length >= max;
  const toggle = (id: string) => onChange(picked.includes(id) ? picked.filter((x) => x !== id) : full ? picked : [...picked, id]);

  return (
    <div>
      {picked.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2">
          {picked.map((id) => {
            const p = people.find((x) => x.id === id);
            if (!p) return null;
            return (
              <span key={id} className="inline-flex items-center gap-1.5 h-7 pl-1 pr-1.5 rounded-full bg-surface-base border border-surface-border text-sm">
                <Avatar displayName={p.displayName} avatarColor={p.avatarColor} size="xs" />
                {p.displayName}
                <button type="button" onClick={() => toggle(id)} className="h-5 w-5 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-surface-hover" aria-label={`Remove ${p.displayName}`}>
                  <X size={12} />
                </button>
              </span>
            );
          })}
        </div>
      )}
      <div className="relative">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people" className="pl-9" aria-label={label} />
      </div>
      <ul className="mt-2 max-h-56 overflow-y-auto rounded-lg border border-surface-border divide-y divide-surface-border" aria-label={label}>
        {list.map((p) => {
          const on = picked.includes(p.id);
          return (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => toggle(p.id)}
                disabled={!on && full}
                aria-pressed={on}
                className={cn("w-full flex items-center gap-2.5 px-3 py-2 text-left hover:bg-surface-hover disabled:opacity-50", on && "bg-primary/5")}
              >
                <Avatar displayName={p.displayName} avatarColor={p.avatarColor} size="xs" />
                <span className="text-sm text-foreground flex-1 truncate">{p.displayName}</span>
                {p.username && <span className="text-2xs text-muted-foreground font-mono">@{p.username}</span>}
                {on && <Check size={14} className="text-primary" />}
              </button>
            </li>
          );
        })}
        {list.length === 0 && <li className="px-3 py-3 text-sm text-muted-foreground">Nobody matches “{q}”</li>}
      </ul>
    </div>
  );
}

export function NewChannelDialog({ people, viewerId, onClose, onCreated }: { people: ChatUser[]; viewerId: string; onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState("");
  const [topic, setTopic] = useState("");
  const [isPrivate, setPrivate] = useState(false);
  const [members, setMembers] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const normalized = normalizeChannelName(name);

  const submit = async () => {
    const problem = channelNameProblem(normalized);
    if (problem) return setError(problem);
    setBusy(true);
    const res = await createChannel({ name: normalized, kind: isPrivate ? "PRIVATE" : "PUBLIC", topic: topic.trim() || null, memberIds: members });
    setBusy(false);
    if (!res.success) return setError(res.error);
    toast.success(`#${res.data.name} created`);
    onCreated(res.data.id);
  };

  return (
    <Dialog
      title="Create a channel"
      description="Channels are where a team talks about one topic, project or client."
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={submit} disabled={busy || !normalized}>
            {busy ? "Creating…" : "Create channel"}
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div>
          <label htmlFor="new-channel-name" className="block text-sm font-medium text-foreground mb-1.5">
            Name
          </label>
          <div className="relative">
            <Hash size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
            <Input
              id="new-channel-name"
              autoFocus
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              placeholder="design-team"
              className="pl-8"
              maxLength={60}
              aria-describedby="new-channel-name-hint"
            />
          </div>
          <p id="new-channel-name-hint" className="text-xs text-muted-foreground mt-1.5">
            {name && normalized !== name.trim() ? `Will be #${normalized || "…"}` : "Lowercase, no spaces: design-team, client-acme"}
          </p>
        </div>
        <Field label="Topic (optional)">
          <Input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="What's this channel for?" maxLength={MAX_TOPIC_LENGTH} />
        </Field>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-foreground mb-1.5">Who can find it</legend>
          {[
            { v: false, icon: Hash, title: "Public", text: "Anyone in the company can find it, read it and join." },
            { v: true, icon: Lock, title: "Private", text: "Only people you add can find it or read it." },
          ].map((o) => (
            <label key={o.title} className={cn("flex items-start gap-3 rounded-lg border px-3 py-2.5 cursor-pointer", isPrivate === o.v ? "border-primary/60 bg-primary/5" : "border-surface-border hover:bg-surface-hover/60")}>
              <input type="radio" name="visibility" checked={isPrivate === o.v} onChange={() => setPrivate(o.v)} className="mt-1 accent-[hsl(var(--primary))]" />
              <span>
                <span className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                  <o.icon size={13} /> {o.title}
                </span>
                <span className="block text-xs text-muted-foreground mt-0.5">{o.text}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <div>
          <p className="text-sm font-medium text-foreground mb-1.5">Add people (optional)</p>
          <PeoplePicker people={people} picked={members} onChange={setMembers} exclude={[viewerId]} label="People to add" />
        </div>
        {error && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {error}
          </p>
        )}
      </form>
    </Dialog>
  );
}

export function NewMessageDialog({ people, viewerId, onClose }: { people: ChatUser[]; viewerId: string; onClose: () => void }) {
  const router = useRouter();
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const open = async (ids = picked) => {
    setBusy(true);
    const res = await openDirectMessage({ userIds: ids.length ? ids : [viewerId] });
    setBusy(false);
    if (!res.success) return toast.error(res.error);
    onClose();
    router.push(`/chat/${res.data.id}`);
  };
  return (
    <Dialog
      title="New message"
      description={`Talk to one person or a small group (up to ${MAX_DM_PEOPLE - 1} people).`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => open()} disabled={busy || picked.length === 0}>
            {busy ? "Opening…" : picked.length > 1 ? "Start group message" : "Start conversation"}
          </Button>
        </>
      }
    >
      <PeoplePicker people={people} picked={picked} onChange={setPicked} max={MAX_DM_PEOPLE - 1} exclude={[viewerId]} label="People to message" />
      <button type="button" onClick={() => open([viewerId])} className="mt-3 text-xs text-muted-foreground hover:text-foreground underline-offset-2 hover:underline">
        Or keep notes to yourself
      </button>
    </Dialog>
  );
}

export function BrowseChannelsDialog({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const router = useRouter();
  const [rows, setRows] = useState<{ id: string; name: string; topic: string | null; memberCount: number; member: boolean }[] | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    browseChannels().then((r) => (r.success ? setRows(r.data) : toast.error(r.error)));
  }, []);
  const shown = (rows ?? []).filter((r) => !q.trim() || r.name.includes(q.trim().toLowerCase()) || (r.topic ?? "").toLowerCase().includes(q.trim().toLowerCase()));
  const join = async (id: string) => {
    setBusy(id);
    const res = await joinChannel({ channelId: id });
    setBusy(null);
    if (!res.success) return toast.error(res.error);
    onChanged();
    onClose();
    router.push(`/chat/${id}`);
  };
  return (
    <Dialog title="Browse channels" description="Public channels anyone in the company can join." onClose={onClose} size="lg" footer={<Button onClick={onClose}>Close</Button>}>
      <div className="relative mb-3">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
        <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search channels" className="pl-9" aria-label="Search channels" />
      </div>
      {!rows ? (
        <div className="flex justify-center py-8">
          <Spinner />
        </div>
      ) : (
        <ul className="divide-y divide-surface-border rounded-lg border border-surface-border max-h-[55vh] overflow-y-auto">
          {shown.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-3 py-2.5">
              <Hash size={15} className="text-muted-foreground shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-foreground truncate">{r.name}</p>
                <p className="text-xs text-muted-foreground truncate">
                  {r.memberCount} {r.memberCount === 1 ? "member" : "members"}
                  {r.topic ? ` · ${r.topic}` : ""}
                </p>
              </div>
              {r.member ? (
                <Button size="sm" onClick={() => { onClose(); router.push(`/chat/${r.id}`); }}>
                  Open
                </Button>
              ) : (
                <>
                  <Button size="sm" variant="ghost" onClick={() => { onClose(); router.push(`/chat/${r.id}`); }}>
                    Preview
                  </Button>
                  <Button size="sm" variant="primary" onClick={() => join(r.id)} disabled={busy === r.id}>
                    {busy === r.id ? "Joining…" : "Join"}
                  </Button>
                </>
              )}
            </li>
          ))}
          {shown.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted-foreground">No channels match.</li>}
        </ul>
      )}
    </Dialog>
  );
}

export function ChannelDetailsDialog({
  channelId,
  people,
  projects,
  viewerId,
  onClose,
  onChanged,
  onLeft,
}: {
  channelId: string;
  people: ChatUser[];
  projects: { id: string; name: string }[];
  viewerId: string;
  onClose: () => void;
  onChanged: () => void;
  onLeft: () => void;
}) {
  const [detail, setDetail] = useState<ChatChannelDetail | null>(null);
  const [tab, setTab] = useState<"about" | "members">("about");
  const [name, setName] = useState("");
  const [topic, setTopic] = useState("");
  const [projectId, setProjectId] = useState("");
  const [adding, setAdding] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const { confirm, dialog } = useConfirm();

  const load = async () => {
    const res = await getChannelDetails({ channelId });
    if (!res.success) {
      toast.error(res.error);
      return onClose();
    }
    setDetail(res.data);
    setName(res.data.name ?? "");
    setTopic(res.data.topic ?? "");
    setProjectId(res.data.projectId ?? "");
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelId]);

  if (!detail) {
    return (
      <Dialog title="Details" onClose={onClose}>
        <div className="flex justify-center py-8">
          <Spinner />
        </div>
      </Dialog>
    );
  }
  const isDm = detail.kind === "DM";
  const dirty = !isDm && (normalizeChannelName(name) !== (detail.name ?? "") || topic.trim() !== (detail.topic ?? "") || projectId !== (detail.projectId ?? ""));

  const save = async () => {
    setBusy(true);
    const res = await updateChannel({
      channelId,
      ...(detail.canManage ? { name: normalizeChannelName(name), projectId: projectId || null } : {}),
      topic: topic.trim() || null,
    });
    setBusy(false);
    if (!res.success) return toast.error(res.error);
    toast.success("Saved");
    await load();
    onChanged();
  };
  const leave = async () => {
    if (!(await confirm({ title: `Leave #${detail.name}?`, description: detail.kind === "PRIVATE" ? "You'll need someone to add you back." : "You can join again any time.", confirmLabel: "Leave channel" }))) return;
    const res = await leaveChannel({ channelId });
    if (!res.success) return toast.error(res.error);
    onLeft();
  };
  const archive = async () => {
    if (!(await confirm({ title: `Archive #${detail.name}?`, description: "Nobody can post in it any more. Its messages stay readable, and you can bring it back later.", confirmLabel: "Archive channel", danger: true }))) return;
    const res = await setChannelArchived({ channelId, archived: !detail.archived });
    if (!res.success) return toast.error(res.error);
    toast.success(detail.archived ? "Channel restored" : "Channel archived");
    await load();
    onChanged();
  };
  const remove = async (u: ChatUser) => {
    if (!(await confirm({ title: `Remove ${u.displayName}?`, description: `They won't see new messages in #${detail.name}${detail.kind === "PRIVATE" ? " and can't read it any more" : ""}.`, confirmLabel: "Remove", danger: true }))) return;
    const res = await removeChannelMember({ channelId, userId: u.id });
    if (!res.success) return toast.error(res.error);
    await load();
    onChanged();
  };
  const addPeople = async () => {
    if (!adding?.length) return setAdding(null);
    setBusy(true);
    const res = await addChannelMembers({ channelId, userIds: adding });
    setBusy(false);
    if (!res.success) return toast.error(res.error);
    toast.success(res.data.added === 1 ? "1 person added" : `${res.data.added} people added`);
    setAdding(null);
    await load();
    onChanged();
  };

  return (
    <Dialog
      title={isDm ? detail.label : `#${detail.name}`}
      description={isDm ? "Direct message" : detail.kind === "PRIVATE" ? "Private channel" : detail.isDefault ? "Everyone in the company is here" : "Public channel"}
      onClose={onClose}
      size="lg"
      footer={
        tab === "about" && !isDm ? (
          <>
            <Button onClick={onClose}>Close</Button>
            <Button variant="primary" onClick={save} disabled={!dirty || busy || detail.archived}>
              {busy ? "Saving…" : "Save changes"}
            </Button>
          </>
        ) : (
          <Button onClick={onClose}>Close</Button>
        )
      }
    >
      <div className="flex gap-1 mb-4 border-b border-surface-border -mt-1" role="tablist">
        {(["about", "members"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn("relative px-3 h-9 text-sm", tab === t ? "text-foreground font-semibold" : "text-muted-foreground hover:text-foreground")}
          >
            {t === "about" ? "About" : `Members (${detail.members.length})`}
            {tab === t && <Mark name="underline" draw stretch className="sk-tab" />}
          </button>
        ))}
      </div>

      {tab === "about" ? (
        isDm ? (
          <p className="text-sm text-muted-foreground">
            Only {detail.label === "Just you" ? "you" : `you and ${detail.label}`} can read this conversation. To include someone else, start a new message with everyone.
          </p>
        ) : (
          <div className="space-y-4">
            <Field label="Name" hint={detail.canManage && !detail.isDefault ? undefined : detail.isDefault ? "The company channel keeps its name" : "Only the channel's creator or an admin can rename it"}>
              <Input value={name} onChange={(e) => setName(e.target.value)} disabled={!detail.canManage || detail.isDefault || detail.archived} maxLength={60} />
            </Field>
            <Field label="Topic">
              <Textarea value={topic} onChange={(e) => setTopic(e.target.value)} rows={2} maxLength={MAX_TOPIC_LENGTH} disabled={detail.archived || !detail.member} placeholder="What's this channel for?" />
            </Field>
            <Field label="Issue updates" hint="New issues and status changes from this project's boards are posted here. Each reader sees an issue's title only if they can open it.">
              <Select value={projectId} onChange={(e) => setProjectId(e.target.value)} disabled={!detail.canManage || detail.archived}>
                <option value="">Off</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    From {p.name}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="flex flex-wrap gap-2 pt-2 border-t border-surface-border">
              {detail.member && !detail.isDefault && (
                <Button variant="ghost" onClick={leave}>
                  <LogOut size={14} /> Leave channel
                </Button>
              )}
              {detail.canManage && !detail.isDefault && (
                <Button variant="ghost" onClick={archive} className="text-red-600 dark:text-red-400">
                  <Archive size={14} /> {detail.archived ? "Restore channel" : "Archive channel"}
                </Button>
              )}
            </div>
          </div>
        )
      ) : (
        <div>
          {!isDm && !detail.isDefault && detail.member && !detail.archived && (
            adding ? (
              <div className="mb-4 rounded-lg border border-surface-border p-3">
                <PeoplePicker people={people} picked={adding} onChange={setAdding} exclude={detail.members.map((m) => m.id)} label="People to add" />
                <div className="flex justify-end gap-2 mt-3">
                  <Button size="sm" onClick={() => setAdding(null)}>
                    Cancel
                  </Button>
                  <Button size="sm" variant="primary" onClick={addPeople} disabled={busy || adding.length === 0}>
                    Add {adding.length || ""}
                  </Button>
                </div>
              </div>
            ) : (
              <Button size="sm" className="mb-3" onClick={() => setAdding([])}>
                <UserPlus size={14} /> Add people
              </Button>
            )
          )}
          <ul className="divide-y divide-surface-border rounded-lg border border-surface-border max-h-[50vh] overflow-y-auto">
            {detail.members.map((m) => (
              <li key={m.id} className="flex items-center gap-2.5 px-3 py-2">
                <Avatar displayName={m.displayName} avatarColor={m.avatarColor} size="xs" />
                <span className="text-sm text-foreground flex-1 truncate">
                  {m.displayName}
                  {m.id === viewerId && <span className="text-muted-foreground"> (you)</span>}
                  {m.id === detail.createdById && !isDm && <span className="ml-1.5 text-2xs text-muted-foreground">created it</span>}
                </span>
                {detail.canManage && !detail.isDefault && m.id !== viewerId && (
                  <button type="button" onClick={() => remove(m)} className="h-7 w-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-red-600 hover:bg-red-500/10" aria-label={`Remove ${m.displayName}`}>
                    <UserMinus size={14} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {dialog}
    </Dialog>
  );
}
