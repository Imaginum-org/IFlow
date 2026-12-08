import { Prisma } from "@prisma/client";

export type ModelMeta = {
  /** Has an `organizationId` column, so every query is scoped to one organization. */
  tenant: boolean;
  /** relation field name → related model name */
  relations: ReadonlyMap<string, string>;
  /** Relation fields whose foreign key lives on this model (e.g. Ticket.column). */
  ownedRelations: readonly string[];
};

type DmmfField = {
  name: string;
  kind: string;
  type: string;
  relationFromFields?: readonly string[];
};
type DmmfModel = { name: string; fields: readonly DmmfField[] };

export function buildModelMeta(models: readonly DmmfModel[]): Map<string, ModelMeta> {
  const out = new Map<string, ModelMeta>();
  for (const m of models) {
    const relations = new Map<string, string>();
    const ownedRelations: string[] = [];
    for (const f of m.fields) {
      if (f.kind !== "object") continue;
      relations.set(f.name, f.type);
      if (f.relationFromFields && f.relationFromFields.length > 0) ownedRelations.push(f.name);
    }
    out.set(m.name, {
      tenant: m.fields.some((f) => f.name === "organizationId" && f.kind === "scalar"),
      relations,
      ownedRelations,
    });
  }
  return out;
}

/** Built once from the generated Prisma client's schema description. */
export const MODEL_META: ReadonlyMap<string, ModelMeta> = buildModelMeta(
  Prisma.dmmf.datamodel.models as unknown as DmmfModel[],
);

export const TENANT_MODELS: readonly string[] = [...MODEL_META].filter(([, m]) => m.tenant).map(([n]) => n);
