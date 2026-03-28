import type { z } from "zod";

import {
  agentEdgeSchema,
  agentNodeSchema,
  agentSpecSchema,
  agentPolicySchema,
  capabilityDraftSchema,
  capabilitySpecSchema,
  edgeKindSchema,
  generationSessionInputSchema,
  generationSessionSchema,
  objectSchemaSchema,
  permissionPolicySchema,
  primitiveTypeSchema,
  schemaFieldSchema,
  simulationContextSchema,
  templateSpecSchema,
  validationReportSchema,
  inputBindingSchema
} from "./schema.js";

export type PrimitiveType = z.infer<typeof primitiveTypeSchema>;
export type SchemaField = z.infer<typeof schemaFieldSchema>;
export type ObjectSchema = z.infer<typeof objectSchemaSchema>;
export type PermissionPolicy = z.infer<typeof permissionPolicySchema>;
export type CapabilitySpec = z.infer<typeof capabilitySpecSchema>;
export type SimulationContext = z.infer<typeof simulationContextSchema>;

export interface RegisteredCapability extends CapabilitySpec {
  simulate?: (
    input: Record<string, unknown>,
    context: SimulationContext
  ) => Promise<Record<string, unknown>> | Record<string, unknown>;
}

export type InputBinding = z.infer<typeof inputBindingSchema>;
export type EdgeKind = z.infer<typeof edgeKindSchema>;
export type AgentNode = z.infer<typeof agentNodeSchema>;
export type AgentEdge = z.infer<typeof agentEdgeSchema>;
export type AgentPolicy = z.infer<typeof agentPolicySchema>;
export type AgentSpec = z.infer<typeof agentSpecSchema>;
export type TemplateSpec = z.infer<typeof templateSpecSchema>;
export type CapabilityDraft = z.infer<typeof capabilityDraftSchema>;
export type ValidationReport = z.infer<typeof validationReportSchema>;
export type GenerationSessionInput = z.infer<typeof generationSessionInputSchema>;
export type GenerationSession = z.infer<typeof generationSessionSchema>;

export interface GenerationOptions {
  modelId?: string;
}

export interface ModelPlugin {
  id: string;
  name: string;
  description: string;
  transform?: (
    result: GenerationResult,
    session: GenerationSession,
    environment: BuiltinEnvironmentLike
  ) => GenerationResult;
}

export interface BuiltinEnvironmentLike {
  registry: {
    get(id: string): CapabilitySpec | undefined;
  };
  templates: {
    get(id: string): TemplateSpec | undefined;
    findBestMatch(text: string): TemplateSpec | undefined;
  };
}

export interface GenerationResult {
  agent?: AgentSpec;
  capabilityDrafts: CapabilityDraft[];
  template?: TemplateSpec;
  rationale: string[];
}

export interface ExportBundle {
  files: Record<string, string>;
}

export interface SimulationResult {
  valid: boolean;
  completedNodeIds: string[];
  finalOutput: Record<string, unknown>;
  trace: string[];
  errors: string[];
}
