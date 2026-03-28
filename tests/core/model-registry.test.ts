import { describe, expect, test } from "vitest";

import { createGenerationSession } from "../../core/session.js";
import { generateFromSession } from "../../core/generator.js";
import { ModelRegistry } from "../../core/model-registry.js";
import { createBuiltinEnvironment } from "../../plugins/builtins.js";

describe("ModelRegistry integration", () => {
  test("uses the selected model plugin to reshape a generated graph", () => {
    const environment = createBuiltinEnvironment();
    environment.models.register({
      id: "graph-optimizer",
      name: "Graph Optimizer",
      description: "Adds an approval gate when the brief mentions review.",
      transform(result, session, builtinEnvironment) {
        if (!result.agent || !/review/i.test(session.goal)) {
          return result;
        }

        const approvalTemplate = builtinEnvironment.templates.get("analysis-review");
        return {
          ...result,
          agent: approvalTemplate?.defaultAgent ?? result.agent,
          rationale: [...result.rationale, "Applied graph-optimizer model transform."]
        };
      }
    });

    const session = createGenerationSession({
      goal: "Review a metrics report before summarizing it.",
      context: "Needs an approval gate.",
      constraints: [],
      successCriteria: []
    });

    const result = generateFromSession(session, environment, {
      modelId: "graph-optimizer"
    });

    expect(result.agent?.templateId).toBe("analysis-review");
    expect(result.rationale).toContain("Applied graph-optimizer model transform.");
  });
});
