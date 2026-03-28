import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, test, vi } from "vitest";

import { createCli } from "../../cli/create-cli.js";

describe("CLI", () => {
  test("exposes the required forge commands", () => {
    const program = createCli();
    const commandNames = program.commands.map((command) => command.name());

    expect(commandNames).toEqual(["init", "generate", "validate", "simulate", "export"]);
  });

  test("rejects an invalid session file for generate", async () => {
    const workspace = await mkdtemp(join(tmpdir(), "agent-forge-cli-"));
    const inputPath = join(workspace, "invalid.session.json");
    const outputPath = join(workspace, "generated.agent.json");
    await writeFile(
      inputPath,
      JSON.stringify({
        context: "Provide the minimal context here.",
        constraints: ["Use public information"],
        successCriteria: ["Generate a concise summary"]
      }),
      "utf8"
    );

    const program = createCli();
    program.exitOverride();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      program.parseAsync(["generate", "--input", inputPath, "--output", outputPath], {
        from: "user"
      })
    ).rejects.toThrow(/goal|commander/i);

    errorSpy.mockRestore();
  });

  test("rejects an invalid agent file for validate", async () => {
    const workspace = await mkdtemp(join(tmpdir(), "agent-forge-cli-"));
    const inputPath = join(workspace, "invalid.agent.json");
    await writeFile(
      inputPath,
      JSON.stringify({
        agent: {
          id: "broken-agent",
          name: "Broken Agent"
        }
      }),
      "utf8"
    );

    const program = createCli();
    program.exitOverride();
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await expect(
      program.parseAsync(["validate", "--input", inputPath], {
        from: "user"
      })
    ).rejects.toThrow(/invalid agent file|invalid input/i);

    logSpy.mockRestore();
  });
});
