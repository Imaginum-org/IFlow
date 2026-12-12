"use client";

import { useState } from "react";
import { Check, ChevronsUpDown, Folder, Pencil, Plus, Trash2 } from "lucide-react";
import type { Project } from "@prisma/client";
import { setProjectCookie } from "@/app/(app)/actions";
import { useRouter } from "next/navigation";
import { createProject, updateProject } from "@/server/actions/project.actions";
import { deleteProject } from "@/server/actions/project";
import { toast } from "sonner";
import { Button, Dialog, Field, Input, Menu, MenuItem, MenuLabel, Textarea } from "@/components/ui";
import { cn } from "@/lib/utils";

export function ProjectSwitcher({
  projects,
  activeProject,
  collapsed,
  isAdmin,
}: {
  projects: Project[];
  activeProject: Project;
  collapsed: boolean;
  isAdmin?: boolean;
}) {
  const [isCreating, setIsCreating] = useState(false);
  const [isDeleting, setIsDeleting] = useState<string | null>(null);
  const [editing, setEditing] = useState<Project | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const router = useRouter();

  async function handleSwitch(projectId: string) {
    await setProjectCookie(projectId);
    router.refresh();
  }

  async function handleDelete(projectId: string) {
    setIsSubmitting(true);
    try {
      const res = await deleteProject(projectId);
      if (res.success) {
        if (activeProject.id === projectId) {
          router.push("/overview");
        } else {
          router.refresh();
        }
      } else {
        toast.error(res.error || "Failed to delete project");
      }
    } catch (error) {
      console.error("Delete project failed:", error);
      toast.error("Network error — couldn't delete project");
    }
    setIsSubmitting(false);
    setIsDeleting(null);
  }

  const badge = (
    <span className="w-5 h-5 rounded bg-foreground text-background flex items-center justify-center flex-shrink-0 text-2xs font-semibold uppercase" aria-hidden="true">
      {activeProject.name.trim().charAt(0) || <Folder size={11} />}
    </span>
  );

  return (
    <div className="relative">
      {collapsed ? (
        // The collapsed rail is too narrow for the list; expand the sidebar to switch.
        <div className="w-full flex items-center justify-center h-9 rounded-lg bg-surface-elevated border border-surface-border" title={activeProject.name} aria-label={`Project: ${activeProject.name}`} role="img">
          {badge}
        </div>
      ) : (
        <Menu
          label="Projects"
          align="stretch"
          className="p-0 overflow-hidden"
          trigger={(props) => (
            <button
              {...props}
              className="w-full flex items-center justify-between gap-2 h-9 px-2 rounded-lg bg-surface-elevated border border-surface-border hover:border-foreground/20 transition-colors focus-visible:outline-none focus-visible:shadow-focus"
              aria-label={`Project: ${activeProject.name}. Switch project`}
            >
              <span className="flex items-center gap-2 overflow-hidden">
                {badge}
                <span className="text-sm font-medium text-foreground truncate">{activeProject.name}</span>
              </span>
              <ChevronsUpDown size={13} className="text-muted-foreground shrink-0" />
            </button>
          )}
        >
          <MenuLabel className="px-3 pt-2.5">Projects</MenuLabel>
          <div className="max-h-60 overflow-y-auto p-1">
            {projects.map((p) => (
              <div key={p.id} className="flex items-center gap-0.5 group">
                <MenuItem
                  type="radio"
                  checked={p.id === activeProject.id}
                  onSelect={() => p.id !== activeProject.id && handleSwitch(p.id)}
                  className={cn("flex-1 justify-between", p.id === activeProject.id ? "text-foreground font-medium" : "text-muted-foreground")}
                >
                  <span className="truncate">{p.name}</span>
                  {p.id === activeProject.id && <Check size={13} className="shrink-0" aria-hidden="true" />}
                </MenuItem>
                {isAdmin && (
                  <MenuItem
                    onSelect={() => setEditing(p)}
                    aria-label={`Edit project ${p.name}`}
                    className="!w-8 shrink-0 justify-center px-0 text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100"
                  >
                    <Pencil size={13} aria-hidden="true" />
                  </MenuItem>
                )}
                {/* The last project can't be deleted: every page needs one. */}
                {isAdmin && projects.length > 1 && (
                  <MenuItem
                    onSelect={() => setIsDeleting(p.id)}
                    aria-label={`Delete project ${p.name}`}
                    danger
                    className="!w-8 shrink-0 justify-center px-0 text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100"
                  >
                    <Trash2 size={13} aria-hidden="true" />
                  </MenuItem>
                )}
              </div>
            ))}
          </div>
          {isAdmin && (
            <div className="p-1 border-t border-surface-border">
              <MenuItem onSelect={() => setIsCreating(true)} icon={<Plus size={14} />} className="font-medium !text-primary hover:!bg-primary/10 focus:!bg-primary/10">
                Create project
              </MenuItem>
            </div>
          )}
        </Menu>
      )}

      {isDeleting && (
        <Dialog
          size="sm"
          title="Delete project?"
          description="This can’t be undone. All boards and issues in it will be lost."
          onClose={() => setIsDeleting(null)}
          footer={
            <>
              <Button onClick={() => setIsDeleting(null)} disabled={isSubmitting}>
                Cancel
              </Button>
              <Button variant="primary" className="!bg-red-600 hover:!bg-red-700 !text-white" loading={isSubmitting} onClick={() => handleDelete(isDeleting)}>
                Delete project
              </Button>
            </>
          }
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-500/10 text-red-500 flex items-center justify-center shrink-0">
              <Trash2 size={18} />
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed pt-1">
              You are about to permanently delete <b className="text-foreground">{projects.find((p) => p.id === isDeleting)?.name}</b>.
            </p>
          </div>
        </Dialog>
      )}

      {editing && (
        <Dialog title="Edit project" description="Boards, their keys and everything in the project stay as they are." onClose={() => !isSubmitting && setEditing(null)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const formData = new FormData(e.currentTarget);
              setIsSubmitting(true);
              const result = await updateProject({
                projectId: editing.id,
                name: String(formData.get("name") ?? ""),
                description: String(formData.get("description") ?? ""),
              }).catch(() => ({ success: false as const, error: "Couldn't reach IFlow. Check your connection." }));
              setIsSubmitting(false);
              if (!result.success) return void toast.error(result.error);
              toast.success("Project saved");
              setEditing(null);
              router.refresh();
            }}
            className="space-y-4"
          >
            <Field label="Name">
              <Input name="name" required maxLength={80} autoFocus defaultValue={editing.name} />
            </Field>
            <Field label="Description" hint="Optional">
              <Textarea name="description" rows={3} maxLength={500} defaultValue={editing.description ?? ""} />
            </Field>
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" onClick={() => setEditing(null)} disabled={isSubmitting}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={isSubmitting}>
                Save project
              </Button>
            </div>
          </form>
        </Dialog>
      )}

      {isCreating && (
        <Dialog
          title="Create project"
          description="Projects group boards, wiki notebooks and the Page Tracker. A new project starts with one board, named after it, with the standard columns."
          onClose={() => setIsCreating(false)}
        >
          <form
            id="create-project-form"
            onSubmit={async (e) => {
              e.preventDefault();
              setIsSubmitting(true);
              try {
                const formData = new FormData(e.currentTarget);
                const result = await createProject({
                  name: formData.get("name") as string,
                  description: formData.get("description") as string,
                });
                setIsSubmitting(false);
                if (result.success) {
                  setIsCreating(false);
                  handleSwitch(result.data.id);
                } else {
                  toast.error(result.error || "Failed to create project");
                }
              } catch (error) {
                console.error("Create project failed:", error);
                setIsSubmitting(false);
                toast.error("Network error — couldn't create project");
              }
            }}
            className="space-y-4"
          >
            <Field label="Name">
              <Input name="name" required autoFocus placeholder="e.g. Acme Website" />
            </Field>
            <Field label="Description" hint="Optional">
              <Textarea name="description" rows={3} placeholder="What is this project about?" />
            </Field>
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" onClick={() => setIsCreating(false)} disabled={isSubmitting}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={isSubmitting}>
                Create project
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
}
