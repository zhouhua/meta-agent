import { randomUUID } from "node:crypto";

import type {
  AgentSpec,
  CapabilityDraft,
  GenerationOptions,
  GenerationResult,
  GenerationSession,
  TemplateSpec
} from "./types.js";
import type { BuiltinEnvironment } from "../plugins/builtins.js";

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const capabilityDraftMatchers: Array<{
  pattern: RegExp;
  create: () => CapabilityDraft;
}> = [
  {
    pattern: /\btranslate|translation|translated\b/i,
    create: () => ({
      id: "translate-text",
      name: "Translate Text",
      purpose: "Translate foreign-language source material into English.",
      interfaceProposal: {
        inputSchema: {
          type: "object",
          required: ["text", "targetLanguage"],
          properties: {
            text: { type: "string" },
            targetLanguage: { type: "string" }
          }
        },
        outputSchema: {
          type: "object",
          required: ["translatedText"],
          properties: {
            translatedText: { type: "string" }
          }
        }
      },
      dependencies: [],
      testDraft: ["Translates a French paragraph into English without losing key facts."],
      risks: ["Requires model-quality review and multilingual regression tests."]
    })
  }
];

const applySessionToTemplate = (template: TemplateSpec, session: GenerationSession): AgentSpec => {
  const agent = clone(template.defaultAgent);
  agent.id = `agent-${randomUUID()}`;
  agent.name = `${template.name} for ${session.goal.slice(0, 36)}`;
  agent.description = `${template.description} Goal: ${session.goal}`;
  agent.templateId = template.id;
  return agent;
};

export const generateFromSession = (
  session: GenerationSession,
  environment: BuiltinEnvironment,
  options: GenerationOptions = {}
): GenerationResult => {
  const text = [
    session.goal,
    session.context,
    session.constraints.join(" "),
    session.successCriteria.join(" "),
    session.clarifications.join(" ")
  ]
    .join(" ")
    .trim();

  const template = environment.templates.findBestMatch(text);
  const capabilityDrafts = capabilityDraftMatchers
    .filter(({ pattern }) => pattern.test(text))
    .map(({ create }) => create())
    .filter((draft) => !environment.registry.get(draft.id));

  const agent = template ? applySessionToTemplate(template, session) : undefined;
  let result: GenerationResult = {
    agent,
    capabilityDrafts,
    template,
    rationale: [
    template
      ? `Matched template ${template.id} from the session brief and clarifications.`
      : "No template matched strongly enough; agent generation was skipped.",
    capabilityDrafts.length > 0
      ? `Detected unsupported behavior and proposed ${capabilityDrafts.length} capability draft(s).`
      : "All requested behavior was covered by existing capabilities."
    ]
  };

  const model = environment.models.get(options.modelId ?? "baseline-planner");
  if (model?.transform) {
    result = model.transform(result, session, environment);
  }
  if (model) {
    result.rationale = [...result.rationale, `Generated with model plugin ${model.id}.`];
  }

  return result;
};
