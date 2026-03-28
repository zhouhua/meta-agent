import { CapabilityRegistry } from "../core/capability-registry.js";
import { ModelRegistry } from "../core/model-registry.js";
import { TemplateCatalog } from "../core/template-layer.js";
import type { GenerationResult, RegisteredCapability, TemplateSpec } from "../core/types.js";

export interface BuiltinEnvironment {
  registry: CapabilityRegistry;
  templates: TemplateCatalog;
  models: ModelRegistry;
}

const createCapability = (capability: RegisteredCapability): RegisteredCapability => capability;

export const createBuiltinEnvironment = (): BuiltinEnvironment => {
  const registry = new CapabilityRegistry();
  const models = new ModelRegistry();

  const capabilities: RegisteredCapability[] = [
    createCapability({
      id: "web-search",
      name: "Web Search",
      description: "Search the public web for relevant documents.",
      inputSchema: {
        type: "object",
        required: ["query"],
        properties: {
          query: { type: "string" }
        }
      },
      outputSchema: {
        type: "object",
        required: ["results"],
        properties: {
          results: { type: "array", items: { type: "string" } }
        }
      },
      permissions: { grants: ["network:read"], denies: [] },
      allowedNext: ["fetch-page"],
      allowedPrevious: [],
      examples: ["Find recent sources about agent tooling."],
      mockOutput: { results: ["https://example.com/source-a", "https://example.com/source-b"] }
    }),
    createCapability({
      id: "fetch-page",
      name: "Fetch Page",
      description: "Fetch the content of a web page.",
      inputSchema: {
        type: "object",
        required: ["url"],
        properties: {
          url: { type: "string" }
        }
      },
      outputSchema: {
        type: "object",
        required: ["content"],
        properties: {
          content: { type: "string" }
        }
      },
      permissions: { grants: ["network:read"], denies: [] },
      allowedNext: ["extract-facts"],
      allowedPrevious: ["web-search"],
      mockOutput: { content: "Fetched article content." }
    }),
    createCapability({
      id: "extract-facts",
      name: "Extract Facts",
      description: "Extract structured findings from raw content.",
      inputSchema: {
        type: "object",
        required: ["content"],
        properties: {
          content: { type: "string" }
        }
      },
      outputSchema: {
        type: "object",
        required: ["facts"],
        properties: {
          facts: { type: "array", items: { type: "string" } }
        }
      },
      permissions: { grants: [], denies: [] },
      allowedNext: ["summarize-brief"],
      allowedPrevious: ["fetch-page", "scrape-source"],
      mockOutput: { facts: ["Fact A", "Fact B"] }
    }),
    createCapability({
      id: "summarize-brief",
      name: "Summarize Brief",
      description: "Compose a concise brief from extracted findings.",
      inputSchema: {
        type: "object",
        required: ["facts"],
        properties: {
          facts: { type: "array", items: { type: "string" } }
        }
      },
      outputSchema: {
        type: "object",
        required: ["summary"],
        properties: {
          summary: { type: "string" }
        }
      },
      permissions: { grants: [], denies: [] },
      allowedNext: [],
      allowedPrevious: ["extract-facts", "analyze-content"],
      mockOutput: { summary: "A concise summary." }
    }),
    createCapability({
      id: "scrape-source",
      name: "Scrape Source",
      description: "Scrape a structured source for raw entries.",
      inputSchema: {
        type: "object",
        required: ["target"],
        properties: {
          target: { type: "string" }
        }
      },
      outputSchema: {
        type: "object",
        required: ["content"],
        properties: {
          content: { type: "string" }
        }
      },
      permissions: { grants: ["network:read"], denies: [] },
      allowedNext: ["extract-facts", "analyze-content"],
      allowedPrevious: [],
      mockOutput: { content: "Scraped records." }
    }),
    createCapability({
      id: "analyze-content",
      name: "Analyze Content",
      description: "Analyze scraped or structured content.",
      inputSchema: {
        type: "object",
        required: ["content"],
        properties: {
          content: { type: "string" }
        }
      },
      outputSchema: {
        type: "object",
        required: ["facts"],
        properties: {
          facts: { type: "array", items: { type: "string" } }
        }
      },
      permissions: { grants: [], denies: [] },
      allowedNext: ["summarize-brief", "human-approval"],
      allowedPrevious: ["scrape-source"],
      mockOutput: { facts: ["Trend 1", "Trend 2"] }
    }),
    createCapability({
      id: "human-approval",
      name: "Human Approval",
      description: "Ask a human reviewer to approve a branch.",
      inputSchema: {
        type: "object",
        required: ["summary"],
        properties: {
          summary: { type: "string" }
        }
      },
      outputSchema: {
        type: "object",
        required: ["approved"],
        properties: {
          approved: { type: "boolean" }
        }
      },
      permissions: { grants: [], denies: [] },
      allowedNext: ["summarize-brief", "fallback-note"],
      allowedPrevious: ["analyze-content"],
      mockOutput: { approved: true },
      simulate: async (_input, context) => ({
        approved: context.approvals["human-approval"] ?? true
      })
    }),
    createCapability({
      id: "fallback-note",
      name: "Fallback Note",
      description: "Emit a fallback note when an upstream step fails or gets rejected.",
      inputSchema: {
        type: "object",
        required: [],
        properties: {}
      },
      outputSchema: {
        type: "object",
        required: ["summary"],
        properties: {
          summary: { type: "string" }
        }
      },
      permissions: { grants: [], denies: [] },
      allowedNext: [],
      allowedPrevious: ["scrape-source", "human-approval"],
      mockOutput: { summary: "Fallback summary." }
    })
  ];

  for (const capability of capabilities) {
    registry.register(capability);
  }

  const templates = new TemplateCatalog(registry);
  const builtinTemplates: TemplateSpec[] = [
    {
      id: "research-assistant",
      name: "Research Assistant",
      description: "Research public sources and summarize findings.",
      goalKeywords: ["research", "investigate", "source", "summary"],
      defaultAgent: {
        id: "research-template-agent",
        name: "Research Assistant",
        description: "Researches a topic from public web sources.",
        templateId: "research-assistant",
        inputSchema: {
          type: "object",
          required: ["goal"],
          properties: {
            goal: { type: "string" }
          }
        },
        outputSchema: {
          type: "object",
          required: ["summary"],
          properties: {
            summary: { type: "string" }
          }
        },
        policy: { deniedPermissions: [] },
        nodes: [
          {
            id: "search",
            capabilityId: "web-search",
            inputs: {
              query: { kind: "input", path: "goal" }
            }
          },
          {
            id: "fetch",
            capabilityId: "fetch-page",
            inputs: {
              url: { kind: "literal", value: "https://example.com/source-a" }
            }
          },
          {
            id: "extract",
            capabilityId: "extract-facts",
            inputs: {
              content: { kind: "node", nodeId: "fetch", outputKey: "content" }
            }
          },
          {
            id: "summarize",
            capabilityId: "summarize-brief",
            inputs: {
              facts: { kind: "node", nodeId: "extract", outputKey: "facts" }
            }
          }
        ],
        edges: [
          { from: "search", to: "fetch", kind: "success" },
          { from: "fetch", to: "extract", kind: "success" },
          { from: "extract", to: "summarize", kind: "success" }
        ]
      }
    },
    {
      id: "scrape-analyst",
      name: "Scrape Analyst",
      description: "Scrape a source, analyze it, then summarize the result.",
      goalKeywords: ["scrape", "crawl", "parse", "analyze"],
      defaultAgent: {
        id: "scrape-template-agent",
        name: "Scrape Analyst",
        description: "Scrapes and analyzes a structured source.",
        templateId: "scrape-analyst",
        inputSchema: {
          type: "object",
          required: ["goal"],
          properties: {
            goal: { type: "string" }
          }
        },
        outputSchema: {
          type: "object",
          required: ["summary"],
          properties: {
            summary: { type: "string" }
          }
        },
        policy: { deniedPermissions: [] },
        nodes: [
          {
            id: "scrape",
            capabilityId: "scrape-source",
            inputs: {
              target: { kind: "input", path: "goal" }
            }
          },
          {
            id: "analyze",
            capabilityId: "analyze-content",
            inputs: {
              content: { kind: "node", nodeId: "scrape", outputKey: "content" }
            }
          },
          {
            id: "summarize",
            capabilityId: "summarize-brief",
            inputs: {
              facts: { kind: "node", nodeId: "analyze", outputKey: "facts" }
            }
          },
          {
            id: "fallback",
            capabilityId: "fallback-note",
            inputs: {}
          }
        ],
        edges: [
          { from: "scrape", to: "analyze", kind: "success" },
          { from: "scrape", to: "fallback", kind: "failure" },
          { from: "analyze", to: "summarize", kind: "success" }
        ]
      }
    },
    {
      id: "analysis-review",
      name: "Analysis Review",
      description: "Analyze content, route through approval, then summarize or fallback.",
      goalKeywords: ["review", "approval", "sign-off", "metrics"],
      defaultAgent: {
        id: "analysis-review-agent",
        name: "Analysis Review",
        description: "Runs analysis with a human approval step.",
        templateId: "analysis-review",
        inputSchema: {
          type: "object",
          required: ["goal"],
          properties: {
            goal: { type: "string" }
          }
        },
        outputSchema: {
          type: "object",
          required: ["summary"],
          properties: {
            summary: { type: "string" }
          }
        },
        policy: { deniedPermissions: [] },
        nodes: [
          {
            id: "scrape",
            capabilityId: "scrape-source",
            inputs: {
              target: { kind: "input", path: "goal" }
            }
          },
          {
            id: "analyze",
            capabilityId: "analyze-content",
            inputs: {
              content: { kind: "node", nodeId: "scrape", outputKey: "content" }
            }
          },
          {
            id: "approve",
            capabilityId: "human-approval",
            inputs: {
              summary: { kind: "literal", value: "Need approval for this analysis" }
            }
          },
          {
            id: "summarize",
            capabilityId: "summarize-brief",
            inputs: {
              facts: { kind: "node", nodeId: "analyze", outputKey: "facts" }
            }
          },
          {
            id: "fallback",
            capabilityId: "fallback-note",
            inputs: {}
          }
        ],
        edges: [
          { from: "scrape", to: "analyze", kind: "success" },
          { from: "analyze", to: "approve", kind: "success" },
          { from: "approve", to: "summarize", kind: "approval-approved" },
          { from: "approve", to: "fallback", kind: "approval-rejected" }
        ]
      }
    }
  ];

  for (const template of builtinTemplates) {
    templates.register(template);
  }

  models.register({
    id: "baseline-planner",
    name: "Baseline Planner",
    description: "Uses template retrieval and constrained atomic capability composition."
  });

  models.register({
    id: "review-optimizer",
    name: "Review Optimizer",
    description: "Prefers approval-aware graphs when the brief suggests review or sign-off.",
    transform(result, session, environment): GenerationResult {
      if (!result.agent || !/review|approval|sign-?off/i.test(`${session.goal} ${session.context}`)) {
        return result;
      }

      const template = environment.templates.get("analysis-review");
      if (!template) {
        return result;
      }

      const agent = JSON.parse(JSON.stringify(template.defaultAgent)) as typeof template.defaultAgent;
      agent.id = result.agent.id;
      agent.name = result.agent.name;
      agent.description = result.agent.description;

      return {
        ...result,
        template,
        agent,
        rationale: [...result.rationale, "Applied review-optimizer transform for approval-aware flow."]
      };
    }
  });

  return {
    registry,
    templates,
    models
  };
};
