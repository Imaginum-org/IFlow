"use client";

import { useState } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";
import { submitContact } from "@/server/public/contact.actions";
import { Button, Field, Input, Select, Textarea } from "@/components/ui";
import { siteButton } from "@/components/site/button";

const SIZES = ["1-10", "11-50", "51-100", "101-250", "251-500", "500+"] as const;

export function ContactForm({ preset, presetLabel }: { preset?: "business" | "enterprise"; presetLabel?: string }) {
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
      <div className="site-form-card" role="status">
        <span className="site-success-ic" aria-hidden="true">
          <CircleCheck size={20} />
        </span>
        <h2 className="site-success-title">Thanks, we’ll be in touch.</h2>
        <p className="site-success-text">
          Someone from the IFlow team will email you within one working day to find a time that suits you.
        </p>
      </div>
    );
  }

  return (
    <form
      noValidate
      className="site-form site-form-card"
      aria-label="Contact the IFlow team"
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
      {presetLabel && <p className="site-form-badge">{presetLabel}</p>}
      <div className="site-form-fields">
        <div className="site-form-pair">
          <Field label="Your name" error={errors.name}>
            <Input className="!h-10 px-3" autoComplete="name" value={v.name} onChange={set("name")} />
          </Field>
          <Field label="Work email" error={errors.email}>
            <Input className="!h-10 px-3" type="email" autoComplete="email" value={v.email} onChange={set("email")} />
          </Field>
        </div>
        <div className="site-form-pair">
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
        {errors.form && (
          <p className="site-form-error" role="alert">
            <CircleAlert size={15} aria-hidden="true" />
            {errors.form}
          </p>
        )}
        <div className="site-form-actions">
          <Button type="submit" variant="primary" size="lg" loading={busy} className={siteButton("primary")}>
            Send
          </Button>
          <p className="site-form-note">We only use these details to reply to you.</p>
        </div>
      </div>
    </form>
  );
}
