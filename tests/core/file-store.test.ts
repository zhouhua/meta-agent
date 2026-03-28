import { mkdtemp, readFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { describe, expect, test } from "vitest";

import { FileStore } from "../../core/file-store.js";
import { createGenerationSession } from "../../core/session.js";
import type { AgentSpec } from "../../core/types.js";

const createAgent = (): AgentSpec => ({
  id: "persisted-agent",
  name: "Persisted Agent",
  description: "Tests persistence.",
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
});

describe("FileStore", () => {
  test("persists and reloads sessions and agents from disk", async () => {
    const rootDir = await mkdtemp(join(tmpdir(), "agent-forge-store-"));
    const store = new FileStore(rootDir);
    const session = createGenerationSession({
      goal: "Research persisted sessions.",
      context: "Persistence test",
      constraints: [],
      successCriteria: []
    });
    const agent = createAgent();

    await store.saveSession(session);
    await store.saveAgent(agent);

    const reloadedSession = await store.getSession(session.id);
    const reloadedAgent = await store.getAgent(agent.id);
    const agentFile = await readFile(join(rootDir, "agents", `${agent.id}.json`), "utf8");

    expect(reloadedSession?.goal).toBe(session.goal);
    expect(reloadedAgent?.name).toBe(agent.name);
    expect(JSON.parse(agentFile).id).toBe(agent.id);
  });
});
