import { describe, expect, test } from "vitest";

import { createExportBundle } from "../../core/exporter.js";
import type { AgentSpec, CapabilityDraft } from "../../core/types.js";

const agent: AgentSpec = {
  id: "export-agent",
  name: "Export Agent",
  description: "Exports a TypeScript skeleton.",
  templateId: "research-assistant",
  inputSchema: {
    type: "object",
    required: ["goal"],
    properties: { goal: { type: "string" } }
  },
  outputSchema: {
    type: "object",
    required: ["summary"],
    properties: { summary: { type: "string" } }
  },
  policy: { deniedPermissions: [] },
  nodes: [
    {
      id: "search",
      capabilityId: "web-search",
      inputs: {
        query: { kind: "input", path: "goal" }
      }
    }
  ],
  edges: []
};

const draft: CapabilityDraft = {
  id: "translate-text",
  name: "Translate Text",
  purpose: "Translate foreign-language materials into English.",
  interfaceProposal: {
    inputSchema: {
      type: "object",
      required: ["text", "targetLanguage"],
      properties: {
        text: { type: "string" },
        targetLanguage: { type: "string" }
      }
    },
    outputSchema: {
      type: "object",
      required: ["translatedText"],
      properties: {
        translatedText: { type: "string" }
      }
    }
  },
  dependencies: [],
  testDraft: ["Translates a French sentence into English."],
  risks: ["Needs model quality review."]
};

describe("createExportBundle", () => {
  test("returns spec, skeleton, test draft, and capability draft artifacts", () => {
    const bundle = createExportBundle(agent, {
      capabilityDrafts: [draft]
    });

    expect(bundle.files["agent-spec.json"]).toContain("\"id\": \"export-agent\"");
    expect(bundle.files["src/agent.ts"]).toContain("export const agentSpec");
    expect(bundle.files["tests/agent.test.ts"]).toContain("describe(\"Export Agent\"");
    expect(bundle.files["capability-drafts/translate-text.json"]).toContain("\"translate-text\"");
  });
});
