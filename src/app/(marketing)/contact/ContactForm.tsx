"use client";

import { useState } from "react";
import { CircleCheck } from "lucide-react";
import { submitContact } from "@/server/public/contact.actions";
import { Button, Field, Input, Select, Textarea } from "@/components/ui";

const SIZES = ["1-10", "11-50", "51-100", "101-250", "251-500", "500+"] as const;

export function ContactForm({ preset }: { preset?: "business" | "enterprise" }) {
  const [v, setV] = useState({
    name: "",
    email: "",
    company: "",
    teamSize: "" as "" | (typeof SIZES)[number],
    message: preset ? `We're interested in the ${preset === "business" ? "Business" : "Enterprise"} plan.` : "",
    website: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setV((s) => ({ ...s, [k]: e.target.value }));

  if (sent) {
    return (
      <div className="rounded-2xl border border-surface-border bg-surface-elevated p-8 h-fit">
        <CircleCheck size={24} className="text-emerald-500" />
        <h2 className="text-[22px] font-semibold mt-4">Thanks, we&apos;ll be in touch.</h2>
        <p className="text-[14.5px] text-muted-foreground mt-2 leading-relaxed">
          Someone from the IFlow team will email you within one working day to find a time that suits you.
        </p>
      </div>
    );
  }

  return (
    <form
      noValidate
      className="rounded-2xl border border-surface-border bg-surface-elevated p-6 sm:p-8 space-y-5 h-fit"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setErrors({});
        const res = await submitContact({
          name: v.name,
          email: v.email.trim().toLowerCase(),
          company: v.company,
          teamSize: v.teamSize || undefined,
          message: v.message || undefined,
          website: v.website,
        });
        setBusy(false);
        if (!res.ok) return setErrors({ [res.field || "form"]: res.error });
        setSent(true);
      }}
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Your name" error={errors.name}>
          <Input className="!h-10 px-3" autoComplete="name" value={v.name} onChange={set("name")} />
        </Field>
        <Field label="Work email" error={errors.email}>
          <Input className="!h-10 px-3" type="email" autoComplete="email" value={v.email} onChange={set("email")} />
        </Field>
        <Field label="Company" error={errors.company}>
          <Input className="!h-10 px-3" autoComplete="organization" value={v.company} onChange={set("company")} />
        </Field>
        <Field label="Team size" error={errors.teamSize}>
          <Select className="!h-10" value={v.teamSize} onChange={set("teamSize")}>
            <option value="">Choose…</option>
            {SIZES.map((s) => (
              <option key={s} value={s}>
                {s} people
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="What would you like to know?" error={errors.message}>
        <Textarea rows={4} value={v.message} onChange={set("message")} maxLength={2000} />
      </Field>
      {/* Honeypot for bots; hidden from people and screen readers. */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" value={v.website} onChange={set("website")} />
      {errors.form && <p className="text-[13px] text-red-600 dark:text-red-400">{errors.form}</p>}
      <Button type="submit" variant="primary" size="lg" loading={busy} className="w-full">
        Send
      </Button>
      <p className="text-[12px] text-muted-foreground">We only use these details to reply to you.</p>
    </form>
  );
}
