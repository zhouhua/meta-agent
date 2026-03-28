import { describe, expect, test } from "vitest";

import { validateAgentSpec } from "../../core/validator.js";
import type { AgentSpec, CapabilitySpec } from "../../core/types.js";

const capabilities = new Map<string, CapabilitySpec>([
  [
    "web-search",
    {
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
      allowedNext: ["summarize-brief"],
      mockOutput: { results: ["https://example.com"] }
    }
  ],
  [
    "summarize-brief",
    {
      id: "summarize-brief",
      name: "Summarize Brief",
      description: "Summarize findings.",
      inputSchema: {
        type: "object",
        required: ["facts"],
        properties: { facts: { type: "array", items: { type: "string" } } }
      },
      outputSchema: {
        type: "object",
        required: ["summary"],
        properties: { summary: { type: "string" } }
      },
      permissions: { grants: [], denies: [] },
      mockOutput: { summary: "Done." }
    }
  ]
]);

const createAgent = (): AgentSpec => ({
  id: "agent-1",
  name: "Agent",
  description: "Test agent.",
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
    },
    {
      id: "summarize",
      capabilityId: "summarize-brief",
      inputs: {
        facts: { kind: "node", nodeId: "search", outputKey: "results" }
      }
    }
  ],
  edges: [
    { from: "search", to: "summarize", kind: "success" }
  ]
});

describe("validateAgentSpec", () => {
  test("returns errors for cycles, missing bindings, and permission violations", () => {
    const agent = createAgent();
    agent.policy.deniedPermissions = ["network:read"];
    agent.nodes[1]!.inputs = {};
    agent.edges.push({ from: "summarize", to: "search", kind: "success" });

    const report = validateAgentSpec(agent, capabilities);

    expect(report.valid).toBe(false);
    expect(report.errors.join(" ")).toMatch(/missing required input/i);
    expect(report.errors.join(" ")).toMatch(/cycle/i);
    expect(report.errors.join(" ")).toMatch(/denied permission/i);
  });

  test("returns errors for illegal capability transitions", () => {
    const agent = createAgent();

    const report = validateAgentSpec(agent, capabilities);

    expect(report.valid).toBe(false);
    expect(report.errors.join(" ")).toMatch(/illegal transition/i);
  });
});
