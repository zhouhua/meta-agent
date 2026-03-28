import { describe, expect, test } from "vitest";

import { CapabilityRegistry } from "../../core/capability-registry.js";
import type { CapabilitySpec } from "../../core/types.js";

const baseCapability = (overrides: Partial<CapabilitySpec> = {}): CapabilitySpec => ({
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
  permissions: {
    grants: ["network:read"],
    denies: []
  },
  examples: ["Find three recent sources about a topic."],
  mockOutput: {
    results: ["https://example.com/a", "https://example.com/b"]
  },
  ...overrides
});

describe("CapabilityRegistry", () => {
  test("registers and retrieves a valid capability", () => {
    const registry = new CapabilityRegistry();
    const capability = baseCapability();

    registry.register(capability);

    expect(registry.get("web-search")).toEqual(capability);
    expect(registry.list()).toHaveLength(1);
  });

  test("rejects duplicate capability ids", () => {
    const registry = new CapabilityRegistry();
    registry.register(baseCapability());

    expect(() => registry.register(baseCapability())).toThrow(/duplicate capability/i);
  });

  test("rejects capabilities with missing dependencies", () => {
    const registry = new CapabilityRegistry();

    expect(() =>
      registry.register(
        baseCapability({
          id: "summarize",
          requires: ["extract-facts"]
        })
      )
    ).toThrow(/missing dependency/i);
  });

  test("rejects conflicting permission grants and denies", () => {
    const registry = new CapabilityRegistry();

    expect(() =>
      registry.register(
        baseCapability({
          permissions: {
            grants: ["network:read"],
            denies: ["network:read"]
          }
        })
      )
    ).toThrow(/conflicting permissions/i);
  });
});
