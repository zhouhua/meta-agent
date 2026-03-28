import { describe, expect, test } from "vitest";

import { simulateAgent } from "../../core/simulator.js";
import type { AgentSpec, RegisteredCapability } from "../../core/types.js";

const registry = new Map<string, RegisteredCapability>([
  [
    "search",
    {
      id: "search",
      name: "Search",
      description: "Search docs.",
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
      mockOutput: { results: ["doc-a", "doc-b"] },
      simulate: async (input) => {
        if (input.query === "fail") {
          throw new Error("upstream failed");
        }
        return { results: ["doc-a", "doc-b"] };
      }
    }
  ],
  [
    "approval",
    {
      id: "approval",
      name: "Approval",
      description: "Human gate.",
      inputSchema: {
        type: "object",
        required: ["summary"],
        properties: { summary: { type: "string" } }
      },
      outputSchema: {
        type: "object",
        required: ["approved"],
        properties: { approved: { type: "boolean" } }
      },
      permissions: { grants: [], denies: [] },
      mockOutput: { approved: true },
      simulate: async (_input, context) => ({
        approved: context.approvals.approval ?? true
      })
    }
  ],
  [
    "compose",
    {
      id: "compose",
      name: "Compose",
      description: "Compose output.",
      inputSchema: {
        type: "object",
        required: ["approved"],
        properties: { approved: { type: "boolean" } }
      },
      outputSchema: {
        type: "object",
        required: ["report"],
        properties: { report: { type: "string" } }
      },
      permissions: { grants: [], denies: [] },
      mockOutput: { report: "approved" },
      simulate: async (input) => ({ report: input.approved ? "approved" : "rejected" })
    }
  ],
  [
    "fallback",
    {
      id: "fallback",
      name: "Fallback",
      description: "Fallback path.",
      inputSchema: {
        type: "object",
        required: [],
        properties: {}
      },
      outputSchema: {
        type: "object",
        required: ["report"],
        properties: { report: { type: "string" } }
      },
      permissions: { grants: [], denies: [] },
      mockOutput: { report: "fallback" },
      simulate: async () => ({ report: "fallback" })
    }
  ]
]);

const createAgent = (): AgentSpec => ({
  id: "sim-agent",
  name: "Simulator Agent",
  description: "Exercise simulator branches.",
  inputSchema: {
    type: "object",
    required: ["goal"],
    properties: { goal: { type: "string" } }
  },
  outputSchema: {
    type: "object",
    required: ["report"],
    properties: { report: { type: "string" } }
  },
  policy: { deniedPermissions: [] },
  nodes: [
    {
      id: "search",
      capabilityId: "search",
      inputs: {
        query: { kind: "input", path: "goal" }
      }
    },
    {
      id: "approval",
      capabilityId: "approval",
      inputs: {
        summary: { kind: "literal", value: "summary" }
      }
    },
    {
      id: "compose",
      capabilityId: "compose",
      inputs: {
        approved: { kind: "node", nodeId: "approval", outputKey: "approved" }
      }
    },
    {
      id: "fallback",
      capabilityId: "fallback",
      inputs: {}
    }
  ],
  edges: [
    { from: "search", to: "approval", kind: "success" },
    { from: "search", to: "fallback", kind: "failure" },
    { from: "approval", to: "compose", kind: "approval-approved" },
    { from: "approval", to: "fallback", kind: "approval-rejected" }
  ]
});

describe("simulateAgent", () => {
  test("simulates the success path", async () => {
    const result = await simulateAgent(createAgent(), registry, {
      goal: "browse docs"
    });

    expect(result.valid).toBe(true);
    expect(result.completedNodeIds).toEqual(["search", "approval", "compose"]);
    expect(result.finalOutput.report).toBe("approved");
  });

  test("simulates a failure fallback path", async () => {
    const result = await simulateAgent(createAgent(), registry, {
      goal: "fail"
    });

    expect(result.completedNodeIds).toEqual(["search", "fallback"]);
    expect(result.finalOutput.report).toBe("fallback");
  });

  test("simulates the approval rejection branch", async () => {
    const result = await simulateAgent(
      createAgent(),
      registry,
      { goal: "browse docs" },
      { approvals: { approval: false } }
    );

    expect(result.completedNodeIds).toEqual(["search", "approval", "fallback"]);
    expect(result.finalOutput.report).toBe("fallback");
  });
});
