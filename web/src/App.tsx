import { useEffect, useMemo, useState, type MouseEvent as ReactMouseEvent } from "react";

import type {
  AgentNode,
  AgentSpec,
  CapabilitySpec,
  EdgeKind,
  TemplateSpec,
  ValidationReport
} from "../../core/types.js";

type GenerationPreview = {
  agent?: AgentSpec;
  rationale: string[];
  capabilityDrafts: Array<{ id: string; name: string }>;
};

type ExampleSession = {
  id: string;
  name: string;
  goal: string;
  context: string;
  constraints: string[];
  successCriteria: string[];
};

type RecentAgent = {
  id: string;
  name: string;
  templateId?: string;
  updatedAt: string;
  nodeCount: number;
};

type NodeLayout = {
  x: number;
  y: number;
};

type DragState = {
  nodeId: string;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
};

const CANVAS_WIDTH = 860;
const CANVAS_HEIGHT = 380;
const NODE_WIDTH = 176;
const NODE_HEIGHT = 72;

const extractValidationTargets = (report: ValidationReport | null) => {
  const invalidNodeIds = new Set<string>();
  const invalidEdges = new Set<string>();
  const nodeErrors = new Map<string, string[]>();
  const edgeErrors = new Map<string, string[]>();

  for (const error of report?.errors ?? []) {
    const nodeMatch = error.match(/^Node\s+([^\s]+)\s+/i);
    if (nodeMatch?.[1]) {
      invalidNodeIds.add(nodeMatch[1]);
      nodeErrors.set(nodeMatch[1], [...(nodeErrors.get(nodeMatch[1]) ?? []), error]);
    }

    const edgeMatch = error.match(/edge\s+([^\s]+)\s+->\s+([^\s]+)/i);
    if (edgeMatch?.[1] && edgeMatch?.[2]) {
      const edgeKey = `${edgeMatch[1]}->${edgeMatch[2]}`;
      invalidEdges.add(edgeKey);
      edgeErrors.set(edgeKey, [...(edgeErrors.get(edgeKey) ?? []), error]);
    }
  }

  return { invalidNodeIds, invalidEdges, nodeErrors, edgeErrors };
};

const apiFetch = async (path: string, init?: RequestInit): Promise<Response> => {
  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "http://localhost";
  return fetch(new URL(path, origin).toString(), init);
};

const defaultCapabilities: CapabilitySpec[] = [
  {
    id: "web-search",
    name: "Web Search",
    description: "Search public sources.",
    inputSchema: { type: "object", required: ["query"], properties: { query: { type: "string" } } },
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
    description: "Turn content into structured findings.",
    inputSchema: { type: "object", required: ["content"], properties: { content: { type: "string" } } },
    outputSchema: {
      type: "object",
      required: ["facts"],
      properties: { facts: { type: "array", items: { type: "string" } } }
    },
    permissions: { grants: [], denies: [] },
    mockOutput: { facts: ["Fact"] }
  }
];

const defaultTemplates: TemplateSpec[] = [
  {
    id: "research-assistant",
    name: "Research Assistant",
    description: "Public web research with structured summarization.",
    goalKeywords: ["research", "investigate"],
    defaultAgent: {
      id: "preview-agent",
      name: "Preview",
      description: "Preview",
      templateId: "research-assistant",
      inputSchema: { type: "object", required: ["goal"], properties: { goal: { type: "string" } } },
      outputSchema: {
        type: "object",
        required: ["summary"],
        properties: { summary: { type: "string" } }
      },
      policy: { deniedPermissions: [] },
      nodes: [],
      edges: []
    }
  }
];

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const getNodeLayout = (node: AgentNode, index: number): NodeLayout => {
  const layout = node.config?.layout as NodeLayout | undefined;
  if (layout && typeof layout.x === "number" && typeof layout.y === "number") {
    return layout;
  }

  return {
    x: 72 + index * 220,
    y: 88 + (index % 2) * 120
  };
};

const applyAutoLayout = (agent: AgentSpec): AgentSpec => ({
  ...agent,
  nodes: agent.nodes.map((node, index) => ({
    ...node,
    config: {
      ...node.config,
      layout: {
        x: 72 + index * 220,
        y: 88 + (index % 2) * 120
      }
    }
  }))
});

export const App = () => {
  const [goal, setGoal] = useState("Research how agent builders validate workflows.");
  const [context, setContext] = useState("Prepare notes for an internal technical review.");
  const [constraintsText, setConstraintsText] = useState("Prefer built-in capabilities");
  const [successCriteriaText, setSuccessCriteriaText] = useState("Produce a valid Agent IR");
  const [preview, setPreview] = useState<GenerationPreview | null>(null);
  const [agent, setAgent] = useState<AgentSpec | null>(null);
  const [capabilities, setCapabilities] = useState<CapabilitySpec[]>(defaultCapabilities);
  const [templates, setTemplates] = useState<TemplateSpec[]>(defaultTemplates);
  const [models, setModels] = useState<Array<{ id: string; name: string }>>([]);
  const [examples, setExamples] = useState<ExampleSession[]>([]);
  const [recentAgents, setRecentAgents] = useState<RecentAgent[]>([]);
  const [selectedModelId, setSelectedModelId] = useState("baseline-planner");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeKey, setSelectedEdgeKey] = useState<string | null>(null);
  const [connectFromId, setConnectFromId] = useState<string>("");
  const [selectedEdgeKind, setSelectedEdgeKind] = useState<EdgeKind>("success");
  const [validationReport, setValidationReport] = useState<ValidationReport | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [statusText, setStatusText] = useState("Ready to generate.");
  const [loading, setLoading] = useState(false);

  const moodLabel = useMemo(() => "Operator workspace for constrained agent design", []);

  useEffect(() => {
    void (async () => {
      try {
        const [modelResponse, capabilityResponse, templateResponse, exampleResponse, agentResponse] = await Promise.all([
          apiFetch("/models").then((response) => response.json()),
          apiFetch("/capabilities").then((response) => response.json()),
          apiFetch("/templates").then((response) => response.json()),
          apiFetch("/examples").then((response) => response.json()),
          apiFetch("/agents").then((response) => response.json())
        ]);
        setModels(modelResponse as Array<{ id: string; name: string }>);
        setCapabilities(capabilityResponse as CapabilitySpec[]);
        setTemplates(templateResponse as TemplateSpec[]);
        setExamples(exampleResponse as ExampleSession[]);
        setRecentAgents(agentResponse as RecentAgent[]);
      } catch {
        setStatusText("API bootstrap unavailable in this environment.");
      }
    })();
  }, []);

  useEffect(() => {
    if (!dragState) {
      return;
    }

    const handleMove = (event: MouseEvent) => {
      setAgent((current) => {
        if (!current) {
          return current;
        }

        return {
          ...current,
          nodes: current.nodes.map((node) =>
            node.id === dragState.nodeId
              ? {
                  ...node,
                  config: {
                    ...node.config,
                    layout: {
                      x: Math.max(24, dragState.originX + (event.clientX - dragState.startX)),
                      y: Math.max(24, dragState.originY + (event.clientY - dragState.startY))
                    }
                  }
                }
              : node
          )
        };
      });
    };

    const handleUp = () => {
      setDragState(null);
      setStatusText("Moved graph node.");
    };

    window.addEventListener("mousemove", handleMove);
    window.addEventListener("mouseup", handleUp, { once: true });

    return () => {
      window.removeEventListener("mousemove", handleMove);
      window.removeEventListener("mouseup", handleUp);
    };
  }, [dragState]);

  const refreshRecentAgents = async () => {
    const response = await apiFetch("/agents");
    setRecentAgents((await response.json()) as RecentAgent[]);
  };

  const setActiveAgent = (nextAgent: AgentSpec | null, nextStatus: string) => {
    if (!nextAgent) {
      setAgent(null);
      setSelectedNodeId(null);
      setSelectedEdgeKey(null);
      setConnectFromId("");
      setValidationReport(null);
      setStatusText(nextStatus);
      return;
    }

    const normalized = applyAutoLayout(nextAgent);
    setAgent(normalized);
    setSelectedNodeId(normalized.nodes[0]?.id ?? null);
    setSelectedEdgeKey(null);
    setConnectFromId(normalized.nodes[0]?.id ?? "");
    setSelectedEdgeKind("success");
    setValidationReport(null);
    setStatusText(nextStatus);
  };

  const generateAgent = async () => {
    setLoading(true);
    try {
      const sessionResponse = await apiFetch("/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goal,
          context,
          constraints: constraintsText
            .split("\n")
            .map((item) => item.trim())
            .filter(Boolean),
          successCriteria: successCriteriaText
            .split("\n")
            .map((item) => item.trim())
            .filter(Boolean)
        })
      });
      const session = (await sessionResponse.json()) as { id: string };
      const generateResponse = await apiFetch(`/sessions/${session.id}/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modelId: selectedModelId })
      });
      const generated = (await generateResponse.json()) as GenerationPreview;
      setPreview(generated);
      setActiveAgent(generated.agent ?? null, `Generated ${generated.agent?.nodes.length ?? 0} graph nodes.`);
    } finally {
      setLoading(false);
    }
  };

  const loadExample = (example: ExampleSession) => {
    setGoal(example.goal);
    setContext(example.context);
    setConstraintsText(example.constraints.join("\n"));
    setSuccessCriteriaText(example.successCriteria.join("\n"));
    setStatusText(`Loaded example ${example.name}.`);
  };

  const openRecentAgent = async (agentId: string, agentName: string) => {
    const response = await apiFetch(`/agents/${agentId}`);
    const payload = (await response.json()) as AgentSpec;
    setActiveAgent(payload, `Loaded saved agent ${agentName}.`);
  };

  const nodes = agent?.nodes ?? [];
  const selectedNode =
    nodes.find((node) => node.id === selectedNodeId) ??
    nodes[0] ??
    null;
  const selectedCapability = capabilities.find((capability) => capability.id === selectedNode?.capabilityId) ?? null;
  const { invalidNodeIds, invalidEdges, nodeErrors, edgeErrors } = extractValidationTargets(validationReport);
  const agentInputKeys = Object.keys(agent?.inputSchema?.properties ?? {});
  const editableInputKeys = Array.from(
    new Set([
      ...(selectedCapability ? Object.keys(selectedCapability.inputSchema?.properties ?? {}) : []),
      ...(selectedNode ? Object.keys(selectedNode.inputs) : [])
    ])
  );

  const nodeLayouts = new Map(nodes.map((node, index) => [node.id, getNodeLayout(node, index)]));

  const getOutputKeysForNode = (nodeId: string): string[] => {
    const sourceNode = nodes.find((node) => node.id === nodeId);
    if (!sourceNode) {
      return [];
    }

    const sourceCapability = capabilities.find((capability) => capability.id === sourceNode.capabilityId);
    return Object.keys(sourceCapability?.outputSchema?.properties ?? {});
  };

  const createDefaultInputs = (capabilityId: string): AgentNode["inputs"] => {
    const capability = capabilities.find((candidate) => candidate.id === capabilityId);
    const firstRequiredField = capability?.inputSchema?.required?.[0];
    if (!firstRequiredField) {
      return {};
    }

    return {
      [firstRequiredField]: { kind: "literal", value: `Configured for ${capabilityId}` }
    };
  };

  const updateSelectedBinding = (
    inputKey: string,
    updater: (binding: AgentNode["inputs"][string] | undefined) => AgentNode["inputs"][string]
  ) => {
    if (!agent || !selectedNode) {
      return;
    }

    setAgent({
      ...agent,
      nodes: agent.nodes.map((node) =>
        node.id === selectedNode.id
          ? {
              ...node,
              inputs: {
                ...node.inputs,
                [inputKey]: updater(node.inputs[inputKey])
              }
            }
          : node
      )
    });
    setValidationReport(null);
  };

  const addNode = () => {
    if (!agent) {
      return;
    }

    const nextId = `node-${agent.nodes.length + 1}`;
    const nextNode: AgentNode = {
      id: nextId,
      capabilityId: capabilities[0]?.id ?? "web-search",
      inputs: {
        query: { kind: "literal", value: "New node" }
      },
      config: {
        layout: {
          x: 72 + agent.nodes.length * 220,
          y: 88 + (agent.nodes.length % 2) * 120
        }
      }
    };

    setAgent({
      ...agent,
      nodes: [...agent.nodes, nextNode]
    });
    setSelectedNodeId(nextId);
    setSelectedEdgeKey(null);
    setConnectFromId(agent.nodes[0]?.id ?? "");
    setValidationReport(null);
    setStatusText(`Added ${nextId}.`);
  };

  const updateSelectedCapability = (capabilityId: string) => {
    if (!agent || !selectedNode) {
      return;
    }

    setAgent({
      ...agent,
      nodes: agent.nodes.map((node) =>
        node.id === selectedNode.id
          ? {
              ...node,
              capabilityId,
              inputs: createDefaultInputs(capabilityId)
            }
          : node
      )
    });
    setValidationReport(null);
    setStatusText(`Updated ${selectedNode.id} to ${capabilityId}.`);
  };

  const updateSelectedInput = (inputKey: string, value: string) => {
    updateSelectedBinding(inputKey, () => ({ kind: "literal", value }));
    setStatusText(`Updated input ${inputKey} on ${selectedNode?.id}.`);
  };

  const updateSelectedInputMode = (inputKey: string, mode: AgentNode["inputs"][string]["kind"]) => {
    const fallbackNodeId = nodes.find((node) => node.id !== selectedNode?.id)?.id ?? "";
    const fallbackInputKey = agentInputKeys[0] ?? "goal";
    updateSelectedBinding(inputKey, (binding) => {
      if (mode === "literal") {
        return {
          kind: "literal",
          value: binding?.kind === "literal" ? binding.value : ""
        };
      }
      if (mode === "input") {
        return {
          kind: "input",
          path: binding?.kind === "input" ? binding.path : fallbackInputKey
        };
      }
      return {
        kind: "node",
        nodeId: binding?.kind === "node" ? binding.nodeId : fallbackNodeId,
        outputKey: binding?.kind === "node" ? binding.outputKey : ""
      };
    });
    setStatusText(`Updated binding mode for ${inputKey}.`);
  };

  const updateSelectedInputPath = (inputKey: string, path: string) => {
    updateSelectedBinding(inputKey, () => ({ kind: "input", path }));
    setStatusText(`Updated session input path for ${inputKey}.`);
  };

  const updateSelectedInputSourceNode = (inputKey: string, nodeId: string) => {
    const outputKeys = getOutputKeysForNode(nodeId);
    updateSelectedBinding(inputKey, (binding) => ({
      kind: "node",
      nodeId,
      outputKey:
        binding?.kind === "node" && binding.outputKey
          ? binding.outputKey
          : (outputKeys[0] ?? "")
    }));
    setStatusText(`Updated source node for ${inputKey}.`);
  };

  const updateSelectedInputOutputKey = (inputKey: string, outputKey: string) => {
    updateSelectedBinding(inputKey, (binding) => ({
      kind: "node",
      nodeId: binding?.kind === "node" ? binding.nodeId : "",
      outputKey
    }));
    setStatusText(`Updated output key for ${inputKey}.`);
  };

  const connectEdge = () => {
    if (!agent || !selectedNode || !connectFromId || connectFromId === selectedNode.id) {
      return;
    }

    const edgeExists = agent.edges.some(
      (edge) =>
        edge.from === connectFromId &&
        edge.to === selectedNode.id &&
        edge.kind === selectedEdgeKind
    );
    if (edgeExists) {
      setStatusText(`Edge ${connectFromId} -[${selectedEdgeKind}]-> ${selectedNode.id} already exists.`);
      return;
    }

    setAgent({
      ...agent,
      edges: [...agent.edges, { from: connectFromId, to: selectedNode.id, kind: selectedEdgeKind }]
    });
    setSelectedEdgeKey(`${connectFromId}->${selectedNode.id}:${selectedEdgeKind}`);
    setValidationReport(null);
    setStatusText(`Connected ${connectFromId} -[${selectedEdgeKind}]-> ${selectedNode.id}.`);
  };

  const deleteSelectedNode = () => {
    if (!agent || !selectedNode) {
      return;
    }

    const nextNodes = agent.nodes.filter((node) => node.id !== selectedNode.id);
    const nextEdges = agent.edges.filter((edge) => edge.from !== selectedNode.id && edge.to !== selectedNode.id);

    setAgent({
      ...agent,
      nodes: nextNodes,
      edges: nextEdges
    });
    setSelectedNodeId(nextNodes[0]?.id ?? null);
    setSelectedEdgeKey(null);
    setConnectFromId(nextNodes[0]?.id ?? "");
    setValidationReport(null);
    setStatusText(`Deleted ${selectedNode.id}.`);
  };

  const validateGraph = async (): Promise<ValidationReport | null> => {
    if (!agent) {
      return null;
    }

    const response = await apiFetch(`/agents/${agent.id}/validate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ agent })
    });
    const report = (await response.json()) as ValidationReport;
    setValidationReport(report);
    setStatusText(report.valid ? "Validation passed." : `Validation found ${report.errors.length} error(s).`);
    return report;
  };

  const exportAgent = async () => {
    if (!agent) {
      return;
    }

    const report = validationReport ?? (await validateGraph());
    if (!report?.valid) {
      setStatusText("Resolve validation errors before export.");
      return;
    }

    const response = await apiFetch(`/agents/${agent.id}/export`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ agent })
    });
    const bundle = (await response.json()) as { files: Record<string, string> };
    setStatusText(`Exported ${Object.keys(bundle.files).length} files.`);
    await refreshRecentAgents();
  };

  const saveGraph = async () => {
    if (!agent) {
      return;
    }

    const response = await apiFetch(`/agents/${agent.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(agent)
    });
    const savedAgent = (await response.json()) as AgentSpec;
    setAgent(savedAgent);
    setStatusText(`Saved ${savedAgent.nodes.length} nodes to persistent storage.`);
    await refreshRecentAgents();
  };

  const autoLayoutGraph = () => {
    if (!agent) {
      return;
    }
    setAgent(applyAutoLayout(agent));
    setStatusText("Applied automatic graph layout.");
  };

  const startDraggingNode = (nodeId: string, event: ReactMouseEvent<HTMLButtonElement>) => {
    const current = nodeLayouts.get(nodeId);
    if (!current) {
      return;
    }

    setSelectedNodeId(nodeId);
    setSelectedEdgeKey(null);
    setDragState({
      nodeId,
      startX: event.clientX,
      startY: event.clientY,
      originX: current.x,
      originY: current.y
    });
  };

  const renderEdgePath = (from: NodeLayout, to: NodeLayout) => {
    const startX = from.x + NODE_WIDTH;
    const startY = from.y + NODE_HEIGHT / 2;
    const endX = to.x;
    const endY = to.y + NODE_HEIGHT / 2;
    const controlX = (startX + endX) / 2;
    return `M ${startX} ${startY} C ${controlX} ${startY}, ${controlX} ${endY}, ${endX} ${endY}`;
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-block">
          <p className="eyebrow">Forge Console</p>
          <h1>Agent Forge</h1>
          <p className="muted">{moodLabel}</p>
        </div>

        <div className="panel">
          <h2>Session Brief</h2>
          <label>
            Goal
            <textarea value={goal} onChange={(event) => setGoal(event.target.value)} rows={4} />
          </label>
          <label>
            Context
            <textarea value={context} onChange={(event) => setContext(event.target.value)} rows={3} />
          </label>
          <label>
            Constraints
            <textarea
              value={constraintsText}
              onChange={(event) => setConstraintsText(event.target.value)}
              rows={3}
            />
          </label>
          <label>
            Success Criteria
            <textarea
              value={successCriteriaText}
              onChange={(event) => setSuccessCriteriaText(event.target.value)}
              rows={3}
            />
          </label>
          <label>
            Model
            <select value={selectedModelId} onChange={(event) => setSelectedModelId(event.target.value)}>
              {(models.length > 0 ? models : [{ id: "baseline-planner", name: "Baseline Planner" }]).map((model) => (
                <option key={model.id} value={model.id}>
                  {model.name}
                </option>
              ))}
            </select>
          </label>
          <button type="button" onClick={generateAgent} disabled={loading}>
            {loading ? "Generating..." : "Generate Agent"}
          </button>
        </div>

        <div className="panel">
          <h2>Examples</h2>
          <ul className="plain-list action-list">
            {examples.map((example) => (
              <li key={example.id}>
                <button type="button" onClick={() => loadExample(example)}>
                  {`Load ${example.name}`}
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="panel">
          <h2>Recent Agents</h2>
          <ul className="plain-list action-list">
            {recentAgents.length > 0 ? (
              recentAgents.map((entry) => (
                <li key={entry.id}>
                  <button type="button" onClick={() => openRecentAgent(entry.id, entry.name)}>
                    {`Open ${entry.name}`}
                  </button>
                </li>
              ))
            ) : (
              <li>No saved agents yet.</li>
            )}
          </ul>
        </div>
      </aside>

      <main className="workspace">
        <section className="hero-plane">
          <div>
            <p className="eyebrow">Core Surfaces</p>
            <h2>Capability Graph</h2>
          </div>
          <p className="muted">
            Build from atomic capabilities, keep templates as memory, and let constrained generation fill the gaps.
          </p>
        </section>

        <section className="workspace-grid">
          <div className="panel graph-panel">
            <h3>Graph Canvas</h3>
            <div className="toolbar">
              <button type="button" onClick={addNode} disabled={!agent}>
                Add Node
              </button>
              <button type="button" onClick={autoLayoutGraph} disabled={!agent}>
                Auto Layout
              </button>
              <button type="button" onClick={validateGraph} disabled={!agent}>
                Validate Graph
              </button>
              <button type="button" onClick={exportAgent} disabled={!agent}>
                Export Agent
              </button>
              <button type="button" onClick={saveGraph} disabled={!agent}>
                Save Graph
              </button>
            </div>

            <div className="graph-canvas" data-testid="graph-canvas">
              <svg className="graph-edges" viewBox={`0 0 ${CANVAS_WIDTH} ${CANVAS_HEIGHT}`}>
                {agent?.edges.map((edge) => {
                  const from = nodeLayouts.get(edge.from);
                  const to = nodeLayouts.get(edge.to);
                  if (!from || !to) {
                    return null;
                  }
                  const key = `${edge.from}->${edge.to}`;
                  const summary = `${edge.from} -[${edge.kind}]-> ${edge.to}`;

                  return (
                    <g
                      key={summary}
                      data-testid={`edge-${edge.from}-${edge.to}-${edge.kind}`}
                      className={[
                        "graph-edge",
                        invalidEdges.has(key) ? "is-invalid" : "",
                        selectedEdgeKey === `${key}:${edge.kind}` ? "is-selected" : ""
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={() => setSelectedEdgeKey(`${key}:${edge.kind}`)}
                    >
                      <path d={renderEdgePath(from, to)} />
                      <text x={(from.x + to.x + NODE_WIDTH) / 2} y={(from.y + to.y) / 2 - 8}>
                        {summary}
                      </text>
                      {edgeErrors.get(key)?.[0] ? (
                        <text className="issue-hint-svg" x={(from.x + to.x + NODE_WIDTH) / 2} y={(from.y + to.y) / 2 + 12}>
                          {edgeErrors.get(key)?.[0]}
                        </text>
                      ) : null}
                    </g>
                  );
                })}
              </svg>

              {nodes.length > 0
                ? nodes.map((node, index) => {
                    const layout = nodeLayouts.get(node.id) ?? getNodeLayout(node, index);
                    return (
                      <button
                        key={node.id}
                        type="button"
                        data-testid={`node-${node.id}`}
                        data-x={layout.x}
                        data-y={layout.y}
                        className={[
                          "graph-node",
                          node.id === selectedNodeId ? "is-selected" : "",
                          invalidNodeIds.has(node.id) ? "is-invalid" : ""
                        ]
                          .filter(Boolean)
                          .join(" ")}
                        style={{
                          left: `${layout.x}px`,
                          top: `${layout.y}px`,
                          width: `${NODE_WIDTH}px`,
                          height: `${NODE_HEIGHT}px`
                        }}
                        onClick={() => {
                          setSelectedNodeId(node.id);
                          setSelectedEdgeKey(null);
                        }}
                        onMouseDown={(event) => startDraggingNode(node.id, event)}
                      >
                        <span>{node.id}</span>
                        <strong>{node.capabilityId}</strong>
                        {nodeErrors.get(node.id)?.[0] ? (
                          <small className="issue-hint">{nodeErrors.get(node.id)?.[0]}</small>
                        ) : null}
                      </button>
                    );
                  })
                : capabilities.map((capability, index) => {
                    const layout = getNodeLayout(
                      {
                        id: capability.id,
                        capabilityId: capability.id,
                        inputs: {}
                      },
                      index
                    );
                    return (
                      <div
                        key={capability.id}
                        className="graph-node is-preview"
                        data-testid={`node-${capability.id}`}
                        data-x={layout.x}
                        data-y={layout.y}
                        style={{
                          left: `${layout.x}px`,
                          top: `${layout.y}px`,
                          width: `${NODE_WIDTH}px`,
                          height: `${NODE_HEIGHT}px`
                        }}
                      >
                        <span>{capability.id}</span>
                        <strong>{capability.name}</strong>
                      </div>
                    );
                  })}
            </div>
          </div>

          <div className="panel">
            <h3>Inspector</h3>
            <ul className="plain-list">
              {selectedNode ? (
                <>
                  <li>
                    <strong>Node</strong>
                    <span>{selectedNode.id}</span>
                  </li>
                  <li>
                    <strong>Capability</strong>
                    <span>{selectedNode.capabilityId}</span>
                  </li>
                  <li>
                    <strong>Inputs</strong>
                    <span>{Object.keys(selectedNode.inputs).join(", ") || "None"}</span>
                  </li>
                </>
              ) : (
                <li>Select a node to inspect its details.</li>
              )}
            </ul>
            {selectedNode ? (
              <div className="inspector-controls">
                <label>
                  Node Capability
                  <select
                    value={selectedCapability?.id ?? ""}
                    onChange={(event) => updateSelectedCapability(event.target.value)}
                  >
                    {capabilities.map((capability) => (
                      <option key={capability.id} value={capability.id}>
                        {capability.id}
                      </option>
                    ))}
                  </select>
                </label>
                {editableInputKeys.map((inputKey) => {
                  const binding = selectedNode.inputs[inputKey];
                  const bindingMode = binding?.kind ?? "literal";
                  const literalValue = binding?.kind === "literal" ? String(binding.value ?? "") : "";
                  const inputPath = binding?.kind === "input" ? binding.path : agentInputKeys[0] ?? "goal";
                  const sourceNode = binding?.kind === "node" ? binding.nodeId : "";
                  const outputKey = binding?.kind === "node" ? binding.outputKey : "";
                  const outputKeyOptions = sourceNode ? getOutputKeysForNode(sourceNode) : [];

                  return (
                    <div key={inputKey} className="binding-group">
                      <label>
                        {`Binding Mode ${inputKey}`}
                        <select
                          value={bindingMode}
                          onChange={(event) =>
                            updateSelectedInputMode(
                              inputKey,
                              event.target.value as AgentNode["inputs"][string]["kind"]
                            )
                          }
                        >
                          <option value="literal">literal</option>
                          <option value="input">input</option>
                          <option value="node">node</option>
                        </select>
                      </label>
                      {bindingMode === "literal" ? (
                        <label>
                          {`Input ${inputKey}`}
                          <input
                            type="text"
                            value={literalValue}
                            onChange={(event) => updateSelectedInput(inputKey, event.target.value)}
                          />
                        </label>
                      ) : null}
                      {bindingMode === "input" ? (
                        <label>
                          {`Session Input ${inputKey}`}
                          {agentInputKeys.length > 0 ? (
                            <select
                              value={inputPath}
                              onChange={(event) => updateSelectedInputPath(inputKey, event.target.value)}
                            >
                              {agentInputKeys.map((key) => (
                                <option key={key} value={key}>
                                  {key}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type="text"
                              value={inputPath}
                              onChange={(event) => updateSelectedInputPath(inputKey, event.target.value)}
                            />
                          )}
                        </label>
                      ) : null}
                      {bindingMode === "node" ? (
                        <>
                          <label>
                            {`Source Node ${inputKey}`}
                            <select
                              value={sourceNode}
                              onChange={(event) => updateSelectedInputSourceNode(inputKey, event.target.value)}
                            >
                              <option value="">Select source node</option>
                              {nodes
                                .filter((node) => node.id !== selectedNode.id)
                                .map((node) => (
                                  <option key={node.id} value={node.id}>
                                    {node.id}
                                  </option>
                                ))}
                            </select>
                          </label>
                          <label>
                            {`Output Key ${inputKey}`}
                            {outputKeyOptions.length > 0 ? (
                              <select
                                value={outputKey}
                                onChange={(event) => updateSelectedInputOutputKey(inputKey, event.target.value)}
                              >
                                {outputKeyOptions.map((key) => (
                                  <option key={key} value={key}>
                                    {key}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type="text"
                                value={outputKey}
                                onChange={(event) => updateSelectedInputOutputKey(inputKey, event.target.value)}
                              />
                            )}
                          </label>
                        </>
                      ) : null}
                    </div>
                  );
                })}
                <label>
                  Connect From
                  <select value={connectFromId} onChange={(event) => setConnectFromId(event.target.value)}>
                    <option value="">Select source node</option>
                    {nodes
                      .filter((node) => node.id !== selectedNode.id)
                      .map((node) => (
                        <option key={node.id} value={node.id}>
                          {node.id}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Edge Kind
                  <select value={selectedEdgeKind} onChange={(event) => setSelectedEdgeKind(event.target.value as EdgeKind)}>
                    <option value="success">success</option>
                    <option value="failure">failure</option>
                    <option value="always">always</option>
                    <option value="approval-approved">approval-approved</option>
                    <option value="approval-rejected">approval-rejected</option>
                  </select>
                </label>
                <div className="toolbar inspector-toolbar">
                  <button type="button" onClick={connectEdge}>
                    Connect Edge
                  </button>
                  <button type="button" onClick={deleteSelectedNode}>
                    Delete Node
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          <div className="panel">
            <h3>Templates</h3>
            <ul className="plain-list">
              {templates.map((template) => (
                <li key={template.id}>
                  <strong>{template.name}</strong>
                  <span>{template.description}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="panel">
            <h3>Generation Rationale</h3>
            <ul className="plain-list">
              {(preview?.rationale ?? ["Choose a brief, map it to a template, then constrain free composition."]).map(
                (line) => (
                  <li key={line}>{line}</li>
                )
              )}
            </ul>
          </div>

          <div className="panel">
            <h3>Capability Drafts</h3>
            <ul className="plain-list">
              {(preview?.capabilityDrafts ?? []).length > 0 ? (
                preview?.capabilityDrafts.map((draft) => <li key={draft.id}>{draft.name}</li>)
              ) : (
                <li>No draft capabilities proposed in this session.</li>
              )}
            </ul>
          </div>

          <div className="panel">
            <h3>Connections</h3>
            <ul className="plain-list">
              {agent?.edges && agent.edges.length > 0 ? (
                agent.edges.map((edge) => {
                  const summary = `${edge.from} -[${edge.kind}]-> ${edge.to}`;
                  const invalid = invalidEdges.has(`${edge.from}->${edge.to}`);

                  return (
                    <li key={summary} className={invalid ? "is-invalid" : ""}>
                      <span>{summary}</span>
                      {edgeErrors.get(`${edge.from}->${edge.to}`)?.[0] ? (
                        <small className="issue-hint">{edgeErrors.get(`${edge.from}->${edge.to}`)?.[0]}</small>
                      ) : null}
                    </li>
                  );
                })
              ) : (
                <li>No edges configured.</li>
              )}
            </ul>
          </div>

          <div className="panel">
            <h3>Validation</h3>
            <ul className="plain-list validation-list">
              {validationReport ? (
                <>
                  <li>
                    <strong>Status</strong>
                    <span>{validationReport.valid ? "valid" : "invalid"}</span>
                  </li>
                  {validationReport.errors.map((error) => (
                    <li key={error}>{error}</li>
                  ))}
                  {validationReport.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                  {validationReport.suggestedFixes.map((fix) => (
                    <li key={fix}>{fix}</li>
                  ))}
                </>
              ) : (
                <li>Run validation to inspect structural issues.</li>
              )}
            </ul>
          </div>

          <div className="panel">
            <h3>Run Status</h3>
            <ul className="plain-list">
              <li>{statusText}</li>
            </ul>
          </div>
        </section>
      </main>
    </div>
  );
};
