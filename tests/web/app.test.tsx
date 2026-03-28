import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { App } from "../../web/src/App.js";

const capabilityFixtures = [
  {
    id: "web-search",
    name: "Web Search",
    description: "Search public sources.",
    inputSchema: {
      type: "object",
      required: ["query"],
      properties: { query: { type: "string" } }
    },
    outputSchema: {
      type: "object",
      required: ["results"],
      properties: { results: { type: "array", items: { type: "string" } } }
    },
    permissions: { grants: ["network:read"], denies: [] },
    mockOutput: { results: ["https://example.com"] }
  },
  {
    id: "extract-facts",
    name: "Extract Facts",
    description: "Extract facts.",
    inputSchema: {
      type: "object",
      required: ["content"],
      properties: { content: { type: "string" } }
    },
    outputSchema: {
      type: "object",
      required: ["facts"],
      properties: { facts: { type: "array", items: { type: "string" } } }
    },
    permissions: { grants: [], denies: [] },
    mockOutput: { facts: ["Fact"] }
  }
];

const templateFixtures = [{ id: "research-assistant", name: "Research Assistant", description: "Template" }];
const modelFixtures = [{ id: "baseline-planner", name: "Baseline Planner" }];
const exampleFixtures = [
  {
    id: "research-session",
    name: "Research Example",
    goal: "Research how browser agents validate workflows.",
    context: "Use this as an internal demo.",
    constraints: ["Use public information"],
    successCriteria: ["Produce a concise summary"]
  }
];

const generatedAgent = {
  id: "agent-1",
  name: "Research Agent",
  description: "Research Agent",
  templateId: "research-assistant",
  inputSchema: { type: "object", required: ["goal"], properties: { goal: { type: "string" } } },
  outputSchema: {
    type: "object",
    required: ["summary"],
    properties: { summary: { type: "string" } }
  },
  policy: { deniedPermissions: [] },
  nodes: [{ id: "search", capabilityId: "web-search", inputs: { query: { kind: "input", path: "goal" } } }],
  edges: []
};

const bindingAgent = {
  id: "agent-2",
  name: "Binding Agent",
  description: "Binding Agent",
  templateId: "research-assistant",
  inputSchema: { type: "object", required: ["goal"], properties: { goal: { type: "string" } } },
  outputSchema: {
    type: "object",
    required: ["summary"],
    properties: { summary: { type: "string" } }
  },
  policy: { deniedPermissions: [] },
  nodes: [
    { id: "search", capabilityId: "web-search", inputs: { query: { kind: "input", path: "goal" } } },
    {
      id: "extract",
      capabilityId: "extract-facts",
      inputs: { content: { kind: "literal", value: "Captured text" } }
    }
  ],
  edges: [{ from: "search", to: "extract", kind: "success" }]
};

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const createFetchMock = () => {
  const savedAgents = new Map<string, unknown>([
    [generatedAgent.id, clone(generatedAgent)],
    [bindingAgent.id, clone(bindingAgent)]
  ]);

  const validations = [
    {
      valid: false,
      errors: [
        "Node node-2 is missing required input binding: content",
        "Illegal transition from web-search to extract-facts on edge search -> node-2"
      ],
      warnings: [],
      suggestedFixes: ["Review capability transitions and required bindings in the Agent IR."]
    },
    {
      valid: true,
      errors: [],
      warnings: [],
      suggestedFixes: []
    }
  ];

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";

    if (url.endsWith("/models")) {
      return { json: async () => modelFixtures };
    }
    if (url.endsWith("/capabilities")) {
      return { json: async () => capabilityFixtures };
    }
    if (url.endsWith("/templates")) {
      return { json: async () => templateFixtures };
    }
    if (url.endsWith("/examples")) {
      return { json: async () => exampleFixtures };
    }
    if (url.endsWith("/agents") && method === "GET") {
      return {
        json: async () => [
          { id: "agent-existing", name: "Existing Agent", updatedAt: "2026-03-28T00:00:00.000Z", nodeCount: 2 }
        ]
      };
    }
    if (url.endsWith("/sessions") && method === "POST") {
      return { json: async () => ({ id: url.includes("session-2") ? "session-2" : "session-1" }) };
    }
    if (url.endsWith("/sessions/session-1/generate")) {
      return {
        json: async () => ({
          agent: clone(generatedAgent),
          rationale: ["Matched template research-assistant from the session brief and clarifications."],
          capabilityDrafts: []
        })
      };
    }
    if (url.endsWith("/sessions/session-2/generate")) {
      return {
        json: async () => ({
          agent: clone(bindingAgent),
          rationale: ["Matched template research-assistant from the session brief and clarifications."],
          capabilityDrafts: []
        })
      };
    }
    if (url.endsWith("/agents/agent-existing") && method === "GET") {
      return { json: async () => clone(bindingAgent) };
    }
    if (url.includes("/agents/") && url.endsWith("/validate")) {
      return { json: async () => validations.shift() ?? { valid: true, errors: [], warnings: [], suggestedFixes: [] } };
    }
    if (url.includes("/agents/") && url.endsWith("/export")) {
      return {
        json: async () => ({
          files: {
            "agent-spec.json": "{}",
            "README.md": "# Exported"
          }
        })
      };
    }
    if (url.includes("/agents/") && method === "PUT") {
      const payload = JSON.parse(String(init?.body));
      savedAgents.set(payload.id, payload);
      return { json: async () => payload };
    }
    if (url.includes("/agents/") && method === "GET") {
      const id = url.split("/agents/")[1];
      return { json: async () => clone(savedAgents.get(id) ?? generatedAgent) };
    }

    throw new Error(`Unhandled fetch: ${method} ${url}`);
  });

  return { fetchMock, savedAgents };
};

describe("App", () => {
  test("renders the Agent Forge operator workspace", async () => {
    const { fetchMock } = createFetchMock();
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);

    expect(screen.getByText("Agent Forge")).toBeInTheDocument();
    expect(screen.getByText("Capability Graph")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Generate Agent" })).toBeInTheDocument();

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });
  });

  test("lets operators edit capability graphs, validate them, export safely, and save the result", async () => {
    const { fetchMock } = createFetchMock();
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);

    await waitFor(() => {
      expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/models"))).toBe(true);
    });

    fireEvent.click(screen.getByRole("button", { name: "Generate Agent" }));

    await waitFor(() => {
      expect(screen.getByText("Generated 1 graph nodes.")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Add Node" }));
    expect(screen.getAllByText("node-2").length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText("Node Capability"), {
      target: { value: "extract-facts" }
    });

    fireEvent.change(screen.getByLabelText("Connect From"), {
      target: { value: "search" }
    });
    fireEvent.change(screen.getByLabelText("Edge Kind"), {
      target: { value: "failure" }
    });
    fireEvent.click(screen.getByRole("button", { name: "Connect Edge" }));
    expect(screen.getAllByText("search -[failure]-> node-2").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Validate Graph" }));
    await waitFor(() => {
      expect(screen.getAllByText(/missing required input binding: content/i).length).toBeGreaterThan(0);
    });

    const invalidNode = screen.getByTestId("node-node-2");
    const invalidEdge = screen.getByTestId("edge-search-node-2-failure");
    expect(invalidNode).toHaveClass("is-invalid");
    expect(invalidEdge).toHaveClass("is-invalid");
    expect(within(invalidNode).getByText(/missing required input binding: content/i)).toBeInTheDocument();
    expect(within(invalidEdge).getByText(/illegal transition from web-search to extract-facts/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Export Agent" }));
    expect(screen.getByText("Resolve validation errors before export.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Input content"), {
      target: { value: "Captured article body" }
    });

    fireEvent.click(screen.getByRole("button", { name: "Validate Graph" }));
    await waitFor(() => {
      expect(screen.getByText("Validation passed.")).toBeInTheDocument();
    });
    expect(screen.getByTestId("node-node-2")).not.toHaveClass("is-invalid");
    expect(screen.getByTestId("edge-search-node-2-failure")).not.toHaveClass("is-invalid");

    fireEvent.click(screen.getByRole("button", { name: "Export Agent" }));
    await waitFor(() => {
      expect(screen.getByText(/Exported 2 files/)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Save Graph" }));

    await waitFor(() => {
      const putCalls = fetchMock.mock.calls.filter(
        ([url, init]) =>
          String(url).endsWith("/agents/agent-1") &&
          typeof init === "object" &&
          init !== null &&
          "method" in init &&
          init.method === "PUT"
      );
      expect(putCalls.length).toBeGreaterThan(0);
      const firstPut = putCalls[0]?.[1] as RequestInit;
      const firstPayload = JSON.parse(String(firstPut.body)) as {
        nodes: Array<{ id: string; inputs: Record<string, { kind: string; value?: string }> }>;
      };
      const editedNode = firstPayload.nodes.find((node) => node.id === "node-2");
      expect(editedNode?.inputs.content?.value).toBe("Captured article body");
    });
  });

  test("lets operators switch input bindings, auto-layout the graph, drag nodes, and reopen saved agents/examples", async () => {
    const { fetchMock } = createFetchMock();
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Load Research Example" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Open Existing Agent" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Load Research Example" }));
    expect(screen.getByDisplayValue("Research how browser agents validate workflows.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Open Existing Agent" }));
    await waitFor(() => {
      expect(screen.getByText("Loaded saved agent Existing Agent.")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("node-extract"));

    fireEvent.change(screen.getByLabelText("Binding Mode content"), {
      target: { value: "input" }
    });
    expect(screen.getByLabelText("Session Input content")).toHaveDisplayValue("goal");

    fireEvent.change(screen.getByLabelText("Binding Mode content"), {
      target: { value: "node" }
    });
    fireEvent.change(screen.getByLabelText("Source Node content"), {
      target: { value: "search" }
    });
    expect(screen.getByLabelText("Output Key content")).toHaveDisplayValue("results");

    fireEvent.click(screen.getByRole("button", { name: "Auto Layout" }));
    expect(screen.getByText("Applied automatic graph layout.")).toBeInTheDocument();

    const node = screen.getByTestId("node-search");
    expect(node).toHaveAttribute("data-x");
    const beforeX = Number(node.getAttribute("data-x"));

    fireEvent.mouseDown(node, { clientX: 120, clientY: 120 });
    fireEvent.mouseMove(window, { clientX: 180, clientY: 170 });
    fireEvent.mouseUp(window);

    const afterX = Number(screen.getByTestId("node-search").getAttribute("data-x"));
    expect(afterX).toBeGreaterThan(beforeX);

    fireEvent.click(screen.getByRole("button", { name: "Save Graph" }));

    await waitFor(() => {
      const putCalls = fetchMock.mock.calls.filter(
        ([url, init]) =>
          String(url).endsWith("/agents/agent-2") &&
          typeof init === "object" &&
          init !== null &&
          "method" in init &&
          init.method === "PUT"
      );
      expect(putCalls.length).toBeGreaterThan(0);
      const payload = JSON.parse(String((putCalls.at(-1)?.[1] as RequestInit).body)) as {
        nodes: Array<{
          id: string;
          config?: { layout?: { x: number; y: number } };
          inputs: Record<string, { kind: string; nodeId?: string; outputKey?: string }>;
        }>;
      };
      const searchNode = payload.nodes.find((entry) => entry.id === "search");
      expect(searchNode?.config?.layout?.x).toBeGreaterThan(0);
    });
  });
});
