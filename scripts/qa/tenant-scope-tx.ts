/**
 * QA live check: the tenant-scoped Prisma client stays scoped inside interactive and
 * batch $transaction, groupBy, nested include, relation filters, nested connect and
 * raw SQL. Complements scripts/db/verify-tenancy.ts. Needs a SEEDED disposable DB
 * with the two seed companies (org_imaginum, org_acme_demo). Read-mostly; any write
 * it attempts targets the other company and must be refused.
 *
 *   DATABASE_URL=postgresql://...@127.0.0.1:<port>/<db> npx tsx scripts/qa/tenant-scope-tx.ts
 */
const dbHost = (() => { try { return new URL(process.env.DATABASE_URL ?? "").hostname; } catch { return ""; } })();
if (!["127.0.0.1", "localhost", "::1"].includes(dbHost)) {
  console.error(`Refusing to run: DATABASE_URL host "${dbHost}" is not local.`);
  process.exit(2);
}
import { prismaFor, TenantScopeError } from "@/lib/prisma";
const A = "org_imaginum", B = "org_acme_demo";
async function main() {
const a = prismaFor(A);
let fails = 0;
const check = (name: string, ok: boolean, extra = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name} ${extra}`); if (!ok) fails++; };
const bTicket = await prismaFor(B).ticket.findFirstOrThrow({ select: { id: true, boardId: true, title: true } });
const bUser = await prismaFor(B).user.findFirstOrThrow({ select: { id: true } });
const aTicket = await a.ticket.findFirstOrThrow({ select: { id: true } });

// interactive tx
const r1 = await a.$transaction(async (tx) => [await tx.ticket.findUnique({ where: { id: bTicket.id } }), await tx.ticket.count()]);
check("interactive tx findUnique(B id) → null", r1[0] === null);
const totalA = await a.ticket.count(); check("interactive tx count == scoped count", r1[1] === totalA, `${r1[1]}/${totalA}`);
const r2 = await a.$transaction(async (tx) => tx.ticket.updateMany({ where: { id: bTicket.id }, data: { title: "pwned" } }));
check("interactive tx updateMany(B id) touches 0", r2.count === 0);
// batch tx
const [b1, b2] = await a.$transaction([a.ticket.findMany({ where: { boardId: bTicket.boardId } }), a.ticket.deleteMany({ where: { id: bTicket.id } })]);
check("batch tx findMany(B board) empty", b1.length === 0); check("batch tx deleteMany(B id) 0", b2.count === 0);
// groupBy / aggregate
const g = await a.ticket.groupBy({ by: ["organizationId"], _count: { _all: true } });
check("groupBy only org A", g.length === 1 && g[0].organizationId === A, JSON.stringify(g));
// nested include from an A row can't reach B rows; nested where on relation
const inc = await a.board.findMany({ include: { tickets: { select: { organizationId: true } }, members: { select: { organizationId: true } } } });
check("nested include all org A", inc.every((b) => b.tickets.every((t) => t.organizationId === A) && b.members.every((m) => m.organizationId === A)));
const rel = await a.ticket.findMany({ where: { board: { organizationId: B } } });
check("relation filter on B org → empty", rel.length === 0);
// object-injection widening (backend #5): where id = {not:""} stays inside org
const w = await a.notification.updateMany({ where: { id: { not: "" } as any, userId: "nobody" }, data: { isRead: true } });
check("object id widening still scoped (count 0 for fake user)", w.count === 0);
// nested connect to B user inside tx
let refused = false;
try { await a.$transaction(async (tx) => tx.ticket.update({ where: { id: aTicket.id }, data: { assignee: { connect: { id: bUser.id } } } })); } catch { refused = true; }
check("tx nested connect to B user refused", refused);
// raw SQL in tx refused
let rawRefused = false;
try { await a.$transaction(async (tx) => (tx as any).$queryRawUnsafe("select 1")); } catch (e) { rawRefused = e instanceof TenantScopeError || /Raw SQL|not a function/i.test(String(e)); console.log("   raw in tx:", String(e).slice(0, 120)); }
check("raw SQL inside tx refused", rawRefused);
const after = await prismaFor(B).ticket.findUniqueOrThrow({ where: { id: bTicket.id }, select: { title: true } });
check("B ticket unchanged", after.title === bTicket.title);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);

}
main().catch((e)=>{console.error(e);process.exit(2);});
