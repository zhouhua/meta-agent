import { randomUUID } from "node:crypto";

import type { GenerationSession, GenerationSessionInput } from "./types.js";

export const createGenerationSession = (input: GenerationSessionInput): GenerationSession => {
  const now = new Date().toISOString();
  return {
    id: randomUUID(),
    ...input,
    clarifications: [],
    createdAt: now,
    updatedAt: now
  };
};

export const refineGenerationSession = (
  session: GenerationSession,
  clarification: string
): GenerationSession => ({
  ...session,
  clarifications: [...session.clarifications, clarification],
  updatedAt: new Date().toISOString()
});
