import { describe, expect, test } from "vitest";

import { CapabilityRegistry } from "../../core/capability-registry.js";
import { TemplateCatalog } from "../../core/template-layer.js";
import type { TemplateSpec } from "../../core/types.js";

const createRegistry = () => {
  const registry = new CapabilityRegistry();
  registry.register({
    id: "web-search",
    name: "Web Search",
    description: "Search the public web.",
    inputSchema: {
      type: "object",
      required: ["query"],
      properties: { query: { type: "string" } }
    },
    outputSchema: {
      type: "object",
      required: ["results"],
      properties: { results: { type: "array", items: { type: "string" } } }
    },
    permissions: { grants: ["network:read"], denies: [] },
    mockOutput: { results: ["https://example.com/result"] }
  });
  return registry;
};

const validTemplate = (): TemplateSpec => ({
  id: "research-template",
  name: "Research Template",
  description: "A baseline research workflow.",
  goalKeywords: ["research", "investigate"],
  defaultAgent: {
    id: "research-agent",
    name: "Research Agent",
    description: "Researches a topic.",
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
  }
});

describe("TemplateCatalog", () => {
  test("registers templates that only use known capabilities", () => {
    const registry = createRegistry();
    const catalog = new TemplateCatalog(registry);

    catalog.register(validTemplate());

    expect(catalog.list()).toHaveLength(1);
  });

  test("rejects templates with unknown capabilities", () => {
    const registry = createRegistry();
    const catalog = new TemplateCatalog(registry);
    const invalidTemplate = validTemplate();
    invalidTemplate.defaultAgent.nodes[0]!.capabilityId = "fetch-page";

    expect(() => catalog.register(invalidTemplate)).toThrow(/unknown capability/i);
  });
});
