import express from "express";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { ZodType } from "zod";

import { createExportBundle, writeExportBundle } from "../../core/exporter.js";
import { FileStore } from "../../core/file-store.js";
import { generateFromSession } from "../../core/generator.js";
import {
  createSessionRequestSchema,
  exportAgentRequestSchema,
  formatSchemaIssues,
  generateSessionRequestSchema,
  refineSessionRequestSchema,
  simulateAgentRequestSchema,
  upsertAgentRequestSchema,
  validateAgentRequestSchema
} from "../../core/schema.js";
import { createGenerationSession, refineGenerationSession } from "../../core/session.js";
import { simulateAgent } from "../../core/simulator.js";
import { validateAgentSpec } from "../../core/validator.js";
import { createBuiltinEnvironment } from "../../plugins/builtins.js";
import type { AgentSpec, GenerationSession } from "../../core/types.js";

const invalidPayload = (response: express.Response, details: string[]) =>
  response.status(400).json({
    error: "Invalid request payload",
    details
  });

const parseRequest = <T>(
  response: express.Response,
  schema: ZodType<T>,
  body: unknown
): T | undefined => {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    invalidPayload(response, formatSchemaIssues(parsed.error));
    return undefined;
  }
  return parsed.data;
};

const loadSession = async (
  sessions: Map<string, GenerationSession>,
  store: FileStore,
  sessionId: string
) => sessions.get(sessionId) ?? (await store.getSession(sessionId));

const loadAgent = async (
  agents: Map<string, AgentSpec>,
  store: FileStore,
  agentId: string
) => agents.get(agentId) ?? (await store.getAgent(agentId));

export const createApp = () => {
  const app = express();
  const environment = createBuiltinEnvironment();
  const store = new FileStore(resolve(".agent-forge-data"));
  const sessions = new Map<string, ReturnType<typeof createGenerationSession>>();
  const agents = new Map<string, AgentSpec>();

  app.use(express.json());

  app.get("/capabilities", (_request, response) => {
    response.json(environment.registry.list());
  });

  app.get("/templates", (_request, response) => {
    response.json(environment.templates.list());
  });

  app.get("/models", (_request, response) => {
    response.json(environment.models.list());
  });

  app.get("/examples", async (_request, response) => {
    const examples = await Promise.all(
      ["research", "scrape", "review"].map(async (name) => {
        const path = resolve("examples", `${name}.session.json`);
        const payload = JSON.parse(await readFile(path, "utf8")) as ReturnType<
          typeof createSessionRequestSchema.parse
        >;
        return {
          id: `${name}-session`,
          name: `${name[0]!.toUpperCase()}${name.slice(1)} Example`,
          ...payload
        };
      })
    );
    response.json(examples);
  });

  app.get("/agents", async (_request, response) => {
    const savedAgents = await store.listAgents();
    response.json(
      savedAgents
        .map((agent) => ({
          id: agent.id,
          name: agent.name,
          templateId: agent.templateId,
          updatedAt: agent.updatedAt,
          nodeCount: agent.nodes.length
        }))
        .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
    );
  });

  app.post("/sessions", async (request, response) => {
    const input = parseRequest(response, createSessionRequestSchema, request.body);
    if (!input) {
      return;
    }

    const session = createGenerationSession(input);
    sessions.set(session.id, session);
    await store.saveSession(session);
    response.status(201).json(session);
  });

  app.post("/sessions/:id/refine", async (request, response) => {
    const session = await loadSession(sessions, store, request.params.id);
    if (!session) {
      response.status(404).json({ error: "Session not found" });
      return;
    }

    const payload = parseRequest(response, refineSessionRequestSchema, request.body ?? {});
    if (!payload) {
      return;
    }

    const refined = refineGenerationSession(session, payload.note);
    sessions.set(refined.id, refined);
    await store.saveSession(refined);
    response.json(refined);
  });

  app.post("/sessions/:id/generate", async (request, response) => {
    const session = await loadSession(sessions, store, request.params.id);
    if (!session) {
      response.status(404).json({ error: "Session not found" });
      return;
    }

    const payload = parseRequest(response, generateSessionRequestSchema, request.body ?? {});
    if (!payload) {
      return;
    }

    const result = generateFromSession(session, environment, {
      modelId: payload.modelId
    });
    if (result.agent) {
      agents.set(result.agent.id, result.agent);
      await store.saveAgent(result.agent);
    }
    response.json(result);
  });

  app.get("/agents/:id", async (request, response) => {
    const agent = await loadAgent(agents, store, request.params.id);
    if (!agent) {
      response.status(404).json({ error: "Agent not found" });
      return;
    }
    response.json(agent);
  });

  app.put("/agents/:id", async (request, response) => {
    const agent = parseRequest(response, upsertAgentRequestSchema, request.body);
    if (!agent) {
      return;
    }
    if (agent.id !== request.params.id) {
      response.status(400).json({ error: "Invalid agent payload" });
      return;
    }
    agents.set(agent.id, agent);
    await store.saveAgent(agent);
    response.json(agent);
  });

  app.post("/agents/:id/validate", async (request, response) => {
    const payload = parseRequest(response, validateAgentRequestSchema, request.body ?? {});
    if (!payload) {
      return;
    }

    const agent = (await loadAgent(agents, store, request.params.id)) ?? payload.agent;
    if (!agent) {
      response.status(404).json({ error: "Agent not found" });
      return;
    }
    response.json(validateAgentSpec(agent, environment.registry.asMap()));
  });

  app.post("/agents/:id/simulate", async (request, response) => {
    const payload = parseRequest(response, simulateAgentRequestSchema, request.body ?? {});
    if (!payload) {
      return;
    }

    const agent = (await loadAgent(agents, store, request.params.id)) ?? payload.agent;
    if (!agent) {
      response.status(404).json({ error: "Agent not found" });
      return;
    }
    const result = await simulateAgent(
      agent,
      environment.registry,
      payload.input ?? { goal: agent.description },
      payload.context
    );
    response.json(result);
  });

  app.post("/agents/:id/export", async (request, response) => {
    const payload = parseRequest(response, exportAgentRequestSchema, request.body ?? {});
    if (!payload) {
      return;
    }

    const agent = (await loadAgent(agents, store, request.params.id)) ?? payload.agent;
    if (!agent) {
      response.status(404).json({ error: "Agent not found" });
      return;
    }

    const bundle = createExportBundle(agent, {
      capabilityDrafts: payload.capabilityDrafts ?? []
    });

    if (payload.outputDir) {
      await writeExportBundle(String(payload.outputDir), bundle);
    }

    response.json(bundle);
  });

  return app;
};
