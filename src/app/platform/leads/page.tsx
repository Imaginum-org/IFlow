import { listSalesLeads } from "@/server/platform/queries";
import { requirePlatformAdmin } from "@/server/platform/guard";
import { Card } from "@/components/ui";

const fmt = (d: Date) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(d);

export default async function LeadsPage() {
  await requirePlatformAdmin();
  const leads = await listSalesLeads();
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight">Sales leads</h1>
        <p className="text-[13px] text-muted-foreground mt-1">From the contact form on the website. Newest first.</p>
      </div>
      {leads.length === 0 ? (
        <Card className="p-8 text-center text-[13px] text-muted-foreground">No leads yet.</Card>
      ) : (
        <div className="grid gap-3">
          {leads.map((l) => (
            <Card key={l.id} className="p-4">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="font-semibold text-[14px]">{l.company}</span>
                <span className="text-[13px]">{l.name}</span>
                <a href={`mailto:${l.email}`} className="text-[13px] text-primary hover:underline">
                  {l.email}
                </a>
                {l.teamSize && <span className="text-[12px] text-muted-foreground">{l.teamSize} people</span>}
                <span className="ml-auto text-[12px] text-muted-foreground">{fmt(l.createdAt)}</span>
              </div>
              {l.message && <p className="text-[13px] text-muted-foreground mt-2 whitespace-pre-wrap">{l.message}</p>}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
