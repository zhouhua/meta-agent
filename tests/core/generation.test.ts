import { describe, expect, test } from "vitest";

import { createGenerationSession, refineGenerationSession } from "../../core/session.js";
import { generateFromSession } from "../../core/generator.js";
import { createBuiltinEnvironment } from "../../plugins/builtins.js";

describe("generateFromSession", () => {
  test("creates a legal research workflow from a research brief", () => {
    const environment = createBuiltinEnvironment();
    let session = createGenerationSession({
      goal: "Research how browser agents validate tool usage safely.",
      context: "We need a concise technical summary.",
      constraints: ["Prefer public web sources"],
      successCriteria: ["Produce an executive summary"]
    });
    session = refineGenerationSession(session, "Focus on recent, technical sources.");

    const result = generateFromSession(session, environment);

    expect(result.agent).toBeDefined();
    expect(result.agent?.templateId).toBe("research-assistant");
    expect(result.agent?.nodes.map((node) => node.capabilityId)).toEqual([
      "web-search",
      "fetch-page",
      "extract-facts",
      "summarize-brief"
    ]);
    expect(result.capabilityDrafts).toHaveLength(0);
  });

  test("creates a capability draft when the brief asks for unsupported behavior", () => {
    const environment = createBuiltinEnvironment();
    const session = createGenerationSession({
      goal: "Translate French market reports and then research the cited vendors.",
      context: "We only have English-speaking reviewers.",
      constraints: [],
      successCriteria: ["Deliver an English summary"]
    });

    const result = generateFromSession(session, environment);

    expect(result.capabilityDrafts).toHaveLength(1);
    expect(result.capabilityDrafts[0]?.id).toBe("translate-text");
    expect(result.agent?.nodes.map((node) => node.capabilityId)).toContain("web-search");
  });
});
