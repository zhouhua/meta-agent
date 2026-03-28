import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { ZodError } from "zod";

import type { AgentSpec, GenerationSession } from "./types.js";
import {
  formatSchemaIssues,
  persistedAgentSpecSchema,
  persistedGenerationSessionSchema
} from "./schema.js";

const readJson = async (path: string): Promise<unknown | undefined> => {
  try {
    return JSON.parse(await readFile(path, "utf8")) as unknown;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
};

const parsePersistedValue = <T>(
  parser: { parse: (input: unknown) => T },
  value: unknown,
  path: string
): T => {
  try {
    return parser.parse(value);
  } catch (error) {
    if (error instanceof ZodError) {
      throw new Error(`Invalid persisted JSON at ${path}: ${formatSchemaIssues(error).join("; ")}`);
    }
    throw error;
  }
};

export class FileStore {
  constructor(private readonly rootDir: string) {}

  private async writeBucket(bucket: string, id: string, value: unknown): Promise<void> {
    const dir = join(this.rootDir, bucket);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, `${id}.json`), `${JSON.stringify(value, null, 2)}\n`, "utf8");
  }

  saveSession(session: GenerationSession): Promise<void> {
    return this.writeBucket("sessions", session.id, session);
  }

  async getSession(id: string): Promise<GenerationSession | undefined> {
    const path = join(this.rootDir, "sessions", `${id}.json`);
    const payload = await readJson(path);
    if (!payload) {
      return undefined;
    }
    return parsePersistedValue(persistedGenerationSessionSchema, payload, path);
  }

  saveAgent(agent: AgentSpec): Promise<void> {
    return this.writeBucket("agents", agent.id, agent);
  }

  async getAgent(id: string): Promise<AgentSpec | undefined> {
    const path = join(this.rootDir, "agents", `${id}.json`);
    const payload = await readJson(path);
    if (!payload) {
      return undefined;
    }
    return parsePersistedValue(persistedAgentSpecSchema, payload, path);
  }

  async listAgents(): Promise<Array<AgentSpec & { updatedAt: string }>> {
    const dir = join(this.rootDir, "agents");
    try {
      const entries = await readdir(dir);
      const agents = await Promise.all(
        entries
          .filter((entry) => entry.endsWith(".json"))
          .map(async (entry) => {
            const path = join(dir, entry);
            const [payload, details] = await Promise.all([readJson(path), stat(path)]);
            if (!payload) {
              return undefined;
            }
            try {
              return {
                ...parsePersistedValue(persistedAgentSpecSchema, payload, path),
                updatedAt: details.mtime.toISOString()
              };
            } catch {
              return undefined;
            }
          })
      );

      return agents.filter((agent): agent is AgentSpec & { updatedAt: string } => Boolean(agent));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return [];
      }
      throw error;
    }
  }
}
