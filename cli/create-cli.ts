import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

import { Command } from "commander";
import type { ZodType } from "zod";

import { createExportBundle, writeExportBundle } from "../core/exporter.js";
import { generateFromSession } from "../core/generator.js";
import {
  agentFilePayloadSchema,
  formatSchemaIssues,
  generationSessionInputSchema
} from "../core/schema.js";
import { createGenerationSession } from "../core/session.js";
import { simulateAgent } from "../core/simulator.js";
import { validateAgentSpec } from "../core/validator.js";
import { createBuiltinEnvironment } from "../plugins/builtins.js";
import type { AgentSpec, GenerationSessionInput } from "../core/types.js";

const readJson = async (filePath: string): Promise<unknown> =>
  JSON.parse(await readFile(resolve(filePath), "utf8")) as unknown;

const readAndParseJson = async <T>(
  filePath: string,
  schema: ZodType<T>,
  label: string
): Promise<T> => {
  const absolutePath = resolve(filePath);
  const parsed = schema.safeParse(await readJson(absolutePath));
  if (!parsed.success) {
    throw new Error(`Invalid ${label} at ${absolutePath}: ${formatSchemaIssues(parsed.error).join("; ")}`);
  }
  return parsed.data;
};

const writeJson = async (filePath: string, value: unknown): Promise<void> => {
  const absolutePath = resolve(filePath);
  await mkdir(dirname(absolutePath), { recursive: true });
  await writeFile(absolutePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
};

const extractAgent = (payload: { agent?: AgentSpec } | AgentSpec): AgentSpec => {
  if ("id" in payload) {
    return payload;
  }
  if (payload.agent) {
    return payload.agent;
  }
  throw new Error("No agent spec found in input file.");
};

export const createCli = (): Command => {
  const program = new Command().name("forge").description("Agent Forge CLI");
  const environment = createBuiltinEnvironment();

  program
    .command("init")
    .description("Create a starter generation session file.")
    .option("-o, --output <file>", "Where to write the session file.", "forge.session.json")
    .action(async (options) => {
      const sessionInput: GenerationSessionInput = generationSessionInputSchema.parse({
        goal: "Research a topic and summarize the findings.",
        context: "Provide the minimal context here.",
        constraints: ["Use public information"],
        successCriteria: ["Generate a concise summary"]
      });
      await writeJson(options.output, sessionInput);
      console.log(`Wrote starter session to ${resolve(options.output)}`);
    });

  program
    .command("generate")
    .description("Generate an agent spec from a session file.")
    .option("-i, --input <file>", "Session file.", "forge.session.json")
    .option("-o, --output <file>", "Output file for the generated agent.", "generated.agent.json")
    .option("-m, --model <id>", "Model plugin id.", "baseline-planner")
    .action(async (options) => {
      const sessionInput = await readAndParseJson(options.input, generationSessionInputSchema, "session file");
      const session = createGenerationSession(sessionInput);
      const result = generateFromSession(session, environment, { modelId: options.model });
      await writeJson(options.output, {
        session,
        agent: result.agent,
        capabilityDrafts: result.capabilityDrafts,
        rationale: result.rationale
      });
      console.log(`Generated agent bundle at ${resolve(options.output)}`);
    });

  program
    .command("validate")
    .description("Validate an agent spec.")
    .option("-i, --input <file>", "Agent spec JSON file.", "generated.agent.json")
    .action(async (options) => {
      const payload = await readAndParseJson(options.input, agentFilePayloadSchema, "agent file");
      const agent = extractAgent(payload);
      const report = validateAgentSpec(agent, environment.registry.asMap());
      console.log(JSON.stringify(report, null, 2));
    });

  program
    .command("simulate")
    .description("Run a dry-run simulation for an agent spec.")
    .option("-i, --input <file>", "Agent spec JSON file.", "generated.agent.json")
    .option("--goal <goal>", "Goal input for the simulation.", "Research safe agent design.")
    .action(async (options) => {
      const payload = await readAndParseJson(options.input, agentFilePayloadSchema, "agent file");
      const agent = extractAgent(payload);
      const result = await simulateAgent(agent, environment.registry, { goal: options.goal });
      console.log(JSON.stringify(result, null, 2));
    });

  program
    .command("export")
    .description("Export a generated TypeScript scaffold.")
    .option("-i, --input <file>", "Agent spec JSON file.", "generated.agent.json")
    .option("-o, --output <dir>", "Output directory.", "exports/default-agent")
    .action(async (options) => {
      const payload = await readAndParseJson(options.input, agentFilePayloadSchema, "agent file");
      const agent = extractAgent(payload);
      const bundle = createExportBundle(agent);
      await writeExportBundle(resolve(options.output), bundle);
      console.log(`Exported scaffold to ${resolve(options.output)}`);
    });

  return program;
};
