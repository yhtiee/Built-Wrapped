// Zod schemas (validation) + matching Gemini response schemas (generation) for each LLM task.

import { z } from "zod";

export const UNIT_KINDS = ["feature", "fix", "refactor", "infra", "docs", "test", "chore"] as const;

// ---------- Step 3: summarize + classify units ----------

export const UnitSummaryZ = z.object({
  unitId: z.string(),
  keep: z.boolean(),
  dropReason: z.string().nullable().optional().transform((v) => v ?? null),
  kind: z.enum(UNIT_KINDS),
  summary: z.string(),
  area: z.string(),
  userFacingCapability: z.string().nullable().optional().transform((v) => v ?? null),
  techUsed: z.array(z.string()).default([]),
  significance: z.number().int().min(1).max(5),
});

export const UnitSummaryBatchZ = z.object({ units: z.array(UnitSummaryZ) });

export const UnitSummaryBatchSchema = {
  type: "OBJECT",
  properties: {
    units: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          unitId: { type: "STRING" },
          keep: { type: "BOOLEAN" },
          dropReason: { type: "STRING", nullable: true },
          kind: { type: "STRING", enum: [...UNIT_KINDS] },
          summary: { type: "STRING" },
          area: { type: "STRING" },
          userFacingCapability: { type: "STRING", nullable: true },
          techUsed: { type: "ARRAY", items: { type: "STRING" } },
          significance: { type: "INTEGER" },
        },
        required: ["unitId", "keep", "kind", "summary", "area", "techUsed", "significance"],
        propertyOrdering: [
          "unitId", "kind", "significance", "keep", "dropReason", "summary", "area", "userFacingCapability", "techUsed",
        ],
      },
    },
  },
  required: ["units"],
};

// ---------- Step 4: synthesize features per repo ----------

export const RepoFeaturesZ = z.object({
  repoSummary: z.object({ whatItIs: z.string(), contribution: z.string() }),
  foundation: z
    .object({ summary: z.string(), unitIds: z.array(z.string()).default([]) })
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  features: z.array(
    z.object({
      name: z.string(),
      oneLiner: z.string(),
      description: z.string(),
      whyItMatters: z.string(),
      kind: z.enum(["feature", "fix"]),
      unitIds: z.array(z.string()).min(1),
      techTags: z.array(z.string()).default([]),
    }),
  ),
});

export const RepoFeaturesSchema = {
  type: "OBJECT",
  properties: {
    repoSummary: {
      type: "OBJECT",
      properties: { whatItIs: { type: "STRING" }, contribution: { type: "STRING" } },
      required: ["whatItIs", "contribution"],
    },
    foundation: {
      type: "OBJECT",
      nullable: true,
      properties: {
        summary: { type: "STRING" },
        unitIds: { type: "ARRAY", items: { type: "STRING" } },
      },
      required: ["summary", "unitIds"],
    },
    features: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
          oneLiner: { type: "STRING" },
          description: { type: "STRING" },
          whyItMatters: { type: "STRING" },
          kind: { type: "STRING", enum: ["feature", "fix"] },
          unitIds: { type: "ARRAY", items: { type: "STRING" } },
          techTags: { type: "ARRAY", items: { type: "STRING" } },
        },
        required: ["name", "oneLiner", "description", "whyItMatters", "kind", "unitIds", "techTags"],
      },
    },
  },
  required: ["repoSummary", "features"],
};

// ---------- Step 4b: describe products ----------

export const ProductsZ = z.object({
  products: z.array(
    z.object({
      productId: z.string(),
      name: z.string(),
      tagline: z.string(),
      whatItIs: z.string(),
      highlightFeatureIds: z.array(z.string()).default([]),
    }),
  ),
});

export const ProductsSchema = {
  type: "OBJECT",
  properties: {
    products: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          productId: { type: "STRING" },
          name: { type: "STRING" },
          tagline: { type: "STRING" },
          whatItIs: { type: "STRING" },
          highlightFeatureIds: { type: "ARRAY", items: { type: "STRING" } },
        },
        required: ["productId", "name", "tagline", "whatItIs", "highlightFeatureIds"],
      },
    },
  },
  required: ["products"],
};

// ---------- Step 6: narrate ----------

export const NarrativeZ = z.object({
  headline: z.string(),
  archetype: z.object({ label: z.string(), reason: z.string() }),
  outroLine: z.string(),
});

export const NarrativeSchema = {
  type: "OBJECT",
  properties: {
    headline: { type: "STRING" },
    archetype: {
      type: "OBJECT",
      properties: { label: { type: "STRING" }, reason: { type: "STRING" } },
      required: ["label", "reason"],
    },
    outroLine: { type: "STRING" },
  },
  required: ["headline", "archetype", "outroLine"],
};
