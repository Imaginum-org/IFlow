"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createProject } from "@/server/actions/project.actions";
import { setProjectCookie } from "@/app/(app)/actions";
import { Button, Field, Input, Textarea } from "@/components/ui";
import { FormNotice } from "./PasswordInput";

/**
 * Shown when a workspace has no projects (e.g. the last one was deleted).
 * Everything else in the app needs a project, so this is the only way forward.
 */
export function CreateFirstProjectForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await createProject({ name: name.trim(), description: description.trim() });
      if (!result.success) {
        setError(result.error || "Couldn't create the project. Try again.");
        setBusy(false);
        return;
      }
      await setProjectCookie(result.data.id);
      router.refresh();
    } catch {
      setError("Network error — couldn't create the project. Try again.");
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="mt-6 space-y-4 text-left">
      <Field label="Project name">
        <Input value={name} onChange={(e) => setName(e.target.value)} required autoFocus placeholder="e.g. Acme Website" />
      </Field>
      <Field label="Description" hint="Optional">
        <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} placeholder="What is this project about?" />
      </Field>
      {error && <FormNotice tone="error">{error}</FormNotice>}
      <Button type="submit" variant="primary" size="lg" className="w-full" loading={busy} disabled={!name.trim()}>
        Create project
      </Button>
    </form>
  );
}
