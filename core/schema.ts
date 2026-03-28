import { z, type ZodError } from "zod";

export const primitiveTypeSchema = z.enum(["string", "number", "boolean", "array", "object"]);

type SchemaFieldShape = {
  type: z.infer<typeof primitiveTypeSchema>;
  items?: SchemaFieldShape;
  properties?: Record<string, SchemaFieldShape>;
};

export const schemaFieldSchema: z.ZodType<SchemaFieldShape> = z.lazy(() =>
  z.object({
    type: primitiveTypeSchema,
    items: schemaFieldSchema.optional(),
    properties: z.record(z.string(), schemaFieldSchema).optional()
  })
);

export const objectSchemaSchema = z.object({
  type: z.literal("object"),
  required: z.array(z.string()).optional(),
  properties: z.record(z.string(), schemaFieldSchema)
});

export const permissionPolicySchema = z.object({
  grants: z.array(z.string()),
  denies: z.array(z.string())
});

export const capabilitySpecSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  inputSchema: objectSchemaSchema,
  outputSchema: objectSchemaSchema,
  permissions: permissionPolicySchema,
  requires: z.array(z.string()).optional(),
  allowedNext: z.array(z.string()).optional(),
  allowedPrevious: z.array(z.string()).optional(),
  examples: z.array(z.string()).optional(),
  mockOutput: z.record(z.string(), z.unknown())
});

export const inputBindingSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("input"),
    path: z.string().min(1)
  }),
  z.object({
    kind: z.literal("node"),
    nodeId: z.string().min(1),
    outputKey: z.string()
  }),
  z.object({
    kind: z.literal("literal"),
    value: z.unknown()
  })
]);

export const edgeKindSchema = z.enum([
  "success",
  "failure",
  "always",
  "approval-approved",
  "approval-rejected"
]);

export const agentNodeSchema = z.object({
  id: z.string().min(1),
  capabilityId: z.string().min(1),
  inputs: z.record(z.string(), inputBindingSchema),
  config: z.record(z.string(), z.unknown()).optional()
});

export const agentEdgeSchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
  kind: edgeKindSchema
});

export const agentPolicySchema = z.object({
  deniedPermissions: z.array(z.string()).default([])
});

export const agentSpecSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  templateId: z.string().optional(),
  inputSchema: objectSchemaSchema,
  outputSchema: objectSchemaSchema,
  policy: agentPolicySchema,
  nodes: z.array(agentNodeSchema),
  edges: z.array(agentEdgeSchema)
});

export const templateSpecSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  goalKeywords: z.array(z.string()),
  defaultAgent: agentSpecSchema
});

export const capabilityDraftSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  purpose: z.string(),
  interfaceProposal: z.object({
    inputSchema: objectSchemaSchema,
    outputSchema: objectSchemaSchema
  }),
  dependencies: z.array(z.string()),
  testDraft: z.array(z.string()),
  risks: z.array(z.string())
});

export const validationReportSchema = z.object({
  valid: z.boolean(),
  errors: z.array(z.string()),
  warnings: z.array(z.string()),
  suggestedFixes: z.array(z.string())
});

export const generationSessionInputSchema = z.object({
  goal: z.string().min(1),
  context: z.string(),
  constraints: z.array(z.string()),
  successCriteria: z.array(z.string())
});

export const generationSessionSchema = generationSessionInputSchema.extend({
  id: z.string().min(1),
  clarifications: z.array(z.string()).default([]),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1)
});

export const simulationContextSchema = z.object({
  approvals: z.record(z.string(), z.boolean()).default({})
});

export const createSessionRequestSchema = generationSessionInputSchema;

export const refineSessionRequestSchema = z.object({
  note: z.string().optional().default("")
});

export const generateSessionRequestSchema = z.object({
  modelId: z.string().optional()
});

export const upsertAgentRequestSchema = agentSpecSchema;

export const validateAgentRequestSchema = z.object({
  agent: agentSpecSchema.optional()
});

export const simulateAgentRequestSchema = z.object({
  agent: agentSpecSchema.optional(),
  input: z.record(z.string(), z.unknown()).optional(),
  context: simulationContextSchema.optional()
});

export const exportAgentRequestSchema = z.object({
  agent: agentSpecSchema.optional(),
  capabilityDrafts: z.array(capabilityDraftSchema).optional(),
  outputDir: z.string().optional()
});

export const agentFilePayloadSchema = z.union([
  agentSpecSchema,
  z.object({
    agent: agentSpecSchema
  })
]);

export const persistedGenerationSessionSchema = generationSessionInputSchema.extend({
  id: z.string().min(1),
  clarifications: z.array(z.string()).default([]),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1)
});

export const persistedAgentSpecSchema = agentSpecSchema.extend({
  policy: agentPolicySchema.default({ deniedPermissions: [] }),
  nodes: z.array(agentNodeSchema).default([]),
  edges: z.array(agentEdgeSchema).default([])
});

const formatIssuePath = (path: PropertyKey[]): string =>
  path.length === 0 ? "root" : path.map((segment) => String(segment)).join(".");

export const formatSchemaIssues = (error: ZodError): string[] =>
  error.issues.map((issue) => `${formatIssuePath(issue.path)}: ${issue.message}`);
