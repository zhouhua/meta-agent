import request from "supertest";
import { describe, expect, test } from "vitest";

import { createApp } from "../../web/server/app.js";

describe("Web API", () => {
  test("rejects an invalid session payload", async () => {
    const app = createApp();

    const response = await request(app).post("/sessions").send({
      context: "Prepare notes for a technical review.",
      constraints: ["Use public information"],
      successCriteria: ["Deliver a concise summary"]
    });

    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/invalid request payload/i);
    expect(response.body.details.join(" ")).toMatch(/goal/i);
  });

  test("creates a session and generates an agent through the shared core", async () => {
    const app = createApp();

    const sessionResponse = await request(app).post("/sessions").send({
      goal: "Research how agent builders validate workflows.",
      context: "Prepare notes for a technical review.",
      constraints: ["Use public information"],
      successCriteria: ["Deliver a concise summary"]
    });

    expect(sessionResponse.status).toBe(201);
    const sessionId = sessionResponse.body.id as string;

    const generateResponse = await request(app).post(`/sessions/${sessionId}/generate`).send({});

    expect(generateResponse.status).toBe(200);
    expect(generateResponse.body.agent.templateId).toBe("research-assistant");
  });

  test("persists generated agents and supports updating them", async () => {
    const app = createApp();

    const sessionResponse = await request(app).post("/sessions").send({
      goal: "Research how agent builders validate workflows.",
      context: "Prepare notes for a technical review.",
      constraints: ["Use public information"],
      successCriteria: ["Deliver a concise summary"]
    });

    const sessionId = sessionResponse.body.id as string;
    const generateResponse = await request(app)
      .post(`/sessions/${sessionId}/generate`)
      .send({ modelId: "baseline-planner" });
    const agent = generateResponse.body.agent as {
      id: string;
      nodes: Array<{ id: string }>;
      edges: Array<{ from: string; to: string }>;
    };

    const updateResponse = await request(app)
      .put(`/agents/${agent.id}`)
      .send({
        ...generateResponse.body.agent,
        nodes: [
          ...generateResponse.body.agent.nodes,
          { id: "review", capabilityId: "human-approval", inputs: { summary: { kind: "literal", value: "Need review" } } }
        ],
        edges: [
          ...generateResponse.body.agent.edges,
          { from: generateResponse.body.agent.nodes[0].id, to: "review", kind: "failure" }
        ]
      });

    expect(updateResponse.status).toBe(200);
    expect(updateResponse.body.nodes).toHaveLength(agent.nodes.length + 1);
    expect(updateResponse.body.edges).toHaveLength(agent.edges.length + 1);

    const fetchResponse = await request(app).get(`/agents/${agent.id}`);
    expect(fetchResponse.status).toBe(200);
    expect(fetchResponse.body.nodes).toHaveLength(agent.nodes.length + 1);
    expect(fetchResponse.body.edges).toHaveLength(agent.edges.length + 1);
    expect(fetchResponse.body.edges.at(-1).kind).toBe("failure");

    const deleteResponse = await request(app)
      .put(`/agents/${agent.id}`)
      .send({
        ...fetchResponse.body,
        nodes: fetchResponse.body.nodes.filter((node: { id: string }) => node.id !== "review"),
        edges: []
      });

    expect(deleteResponse.status).toBe(200);
    expect(deleteResponse.body.nodes.some((node: { id: string }) => node.id === "review")).toBe(false);
    expect(deleteResponse.body.edges).toHaveLength(0);
  });

  test("returns validation errors for an edited illegal transition", async () => {
    const app = createApp();

    const sessionResponse = await request(app).post("/sessions").send({
      goal: "Research how agent builders validate workflows.",
      context: "Prepare notes for a technical review.",
      constraints: ["Use public information"],
      successCriteria: ["Deliver a concise summary"]
    });

    const sessionId = sessionResponse.body.id as string;
    const generateResponse = await request(app).post(`/sessions/${sessionId}/generate`).send({});
    const agent = {
      ...generateResponse.body.agent,
      nodes: [
        ...generateResponse.body.agent.nodes,
        { id: "node-2", capabilityId: "extract-facts", inputs: {} }
      ],
      edges: [
        ...generateResponse.body.agent.edges,
        { from: "search", to: "node-2", kind: "failure" }
      ]
    };

    await request(app).put(`/agents/${agent.id}`).send(agent);
    const validateResponse = await request(app).post(`/agents/${agent.id}/validate`).send({});

    expect(validateResponse.status).toBe(200);
    expect(validateResponse.body.valid).toBe(false);
    expect(validateResponse.body.errors.join(" ")).toMatch(/illegal transition/i);
  });

  test("lists available model plugins", async () => {
    const app = createApp();

    const response = await request(app).get("/models");

    expect(response.status).toBe(200);
    expect(response.body.map((model: { id: string }) => model.id)).toContain("baseline-planner");
  });

  test("lists bundled examples for import", async () => {
    const app = createApp();

    const response = await request(app).get("/examples");

    expect(response.status).toBe(200);
    expect(response.body.map((example: { id: string }) => example.id)).toContain("research-session");
  });

  test("lists recently saved agents", async () => {
    const app = createApp();

    const sessionResponse = await request(app).post("/sessions").send({
      goal: "Research how agent builders validate workflows.",
      context: "Prepare notes for a technical review.",
      constraints: ["Use public information"],
      successCriteria: ["Deliver a concise summary"]
    });

    const generateResponse = await request(app)
      .post(`/sessions/${sessionResponse.body.id}/generate`)
      .send({ modelId: "baseline-planner" });

    const response = await request(app).get("/agents");

    expect(response.status).toBe(200);
    expect(response.body.some((agent: { id: string }) => agent.id === generateResponse.body.agent.id)).toBe(true);
  });

  test("rejects an invalid agent update payload", async () => {
    const app = createApp();

    const response = await request(app).put("/agents/agent-1").send({
      id: "agent-1",
      name: "Broken Agent"
    });

    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/invalid request payload/i);
  });

  test("rejects an invalid export payload", async () => {
    const app = createApp();

    const sessionResponse = await request(app).post("/sessions").send({
      goal: "Research how agent builders validate workflows.",
      context: "Prepare notes for a technical review.",
      constraints: ["Use public information"],
      successCriteria: ["Deliver a concise summary"]
    });

    const generateResponse = await request(app)
      .post(`/sessions/${sessionResponse.body.id}/generate`)
      .send({ modelId: "baseline-planner" });

    const response = await request(app)
      .post(`/agents/${generateResponse.body.agent.id}/export`)
      .send({ capabilityDrafts: "bad-payload" });

    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/invalid request payload/i);
  });
});
