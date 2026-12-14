import { test } from "node:test";
import assert from "node:assert/strict";
import { Prisma } from "@prisma/client";
import { deletionOrder } from "./purge";

test("every company table is emptied, each after the tables that point at it", () => {
  const models = Prisma.dmmf.datamodel.models as unknown as NonNullable<Parameters<typeof deletionOrder>[0]>;
  const order = deletionOrder();
  const tenant = models.filter((m) => m.fields.some((f) => f.name === "organizationId" && f.kind === "scalar"));
  assert.equal(order.length, tenant.length);
  const pos = new Map(order.map((t, i) => [t, i]));
  for (const m of tenant) {
    for (const f of m.fields) {
      if (f.kind !== "object" || !f.relationFromFields?.length || f.type === m.name) continue;
      const target = tenant.find((x) => x.name === f.type);
      if (!target) continue;
      assert.ok(pos.get(m.dbName ?? m.name)! < pos.get(target.dbName ?? target.name)!, `${m.name} before ${target.name}`);
    }
  }
  assert.ok(pos.get("Ticket")! < pos.get("Board")!);
  assert.ok(pos.get("Comment")! < pos.get("User")!);
});

test("a cycle is reported instead of looping", () => {
  const f = (name: string, type: string, from?: string[]) => ({ name, kind: from ? "object" : "scalar", type, relationFromFields: from });
  const models = [
    { name: "A", fields: [f("organizationId", "String"), f("b", "B", ["bId"])] },
    { name: "B", fields: [f("organizationId", "String"), f("a", "A", ["aId"])] },
  ];
  assert.throws(() => deletionOrder(models), /cycle/);
});
