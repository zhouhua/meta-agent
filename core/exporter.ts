import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import type { AgentSpec, CapabilityDraft, ExportBundle } from "./types.js";

const toJson = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

export const createExportBundle = (
  agent: AgentSpec,
  options: {
    capabilityDrafts?: CapabilityDraft[];
  } = {}
): ExportBundle => {
  const files: Record<string, string> = {
    "agent-spec.json": toJson(agent),
    "src/agent.ts": `export const agentSpec = ${JSON.stringify(agent, null, 2)} as const;\n`,
    "tests/agent.test.ts": `import { describe, expect, test } from "vitest";\n\nimport { agentSpec } from "../src/agent.js";\n\ndescribe("${agent.name}", () => {\n  test("defines at least one node", () => {\n    expect(agentSpec.nodes.length).toBeGreaterThan(0);\n  });\n});\n`,
    "README.md": `# ${agent.name}\n\n${agent.description}\n`
  };

  for (const draft of options.capabilityDrafts ?? []) {
    files[`capability-drafts/${draft.id}.json`] = toJson(draft);
  }

  return { files };
};

export const writeExportBundle = async (outputDir: string, bundle: ExportBundle): Promise<void> => {
  await mkdir(outputDir, { recursive: true });

  for (const [relativePath, contents] of Object.entries(bundle.files)) {
    const targetPath = join(outputDir, relativePath);
    await mkdir(dirname(targetPath), { recursive: true });
    await writeFile(targetPath, contents, "utf8");
  }
};
