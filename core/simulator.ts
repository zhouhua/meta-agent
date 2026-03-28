import { CapabilityRegistry } from "./capability-registry.js";
import { validateAgentSpec } from "./validator.js";
import type {
  AgentSpec,
  RegisteredCapability,
  SimulationContext,
  SimulationResult
} from "./types.js";

const defaultContext: SimulationContext = { approvals: {} };

const getCapability = (
  registry: CapabilityRegistry | Map<string, RegisteredCapability>,
  capabilityId: string
): RegisteredCapability | undefined =>
  registry instanceof CapabilityRegistry ? registry.getRuntime(capabilityId) : registry.get(capabilityId);

const resolveBinding = (
  binding: AgentSpec["nodes"][number]["inputs"][string],
  initialInput: Record<string, unknown>,
  outputs: Map<string, Record<string, unknown>>
) => {
  if (binding.kind === "input") {
    return initialInput[binding.path];
  }
  if (binding.kind === "literal") {
    return binding.value;
  }
  return outputs.get(binding.nodeId)?.[binding.outputKey];
};

const outgoingKindsForResult = (output: Record<string, unknown>, failed: boolean): string[] => {
  if (failed) {
    return ["failure", "always"];
  }
  if (typeof output.approved === "boolean") {
    return [output.approved ? "approval-approved" : "approval-rejected", "always", "success"];
  }
  return ["success", "always"];
};

export const simulateAgent = async (
  agent: AgentSpec,
  registry: CapabilityRegistry | Map<string, RegisteredCapability>,
  initialInput: Record<string, unknown>,
  context: SimulationContext = defaultContext
): Promise<SimulationResult> => {
  const capabilityMap = registry instanceof CapabilityRegistry ? registry.asMap() : registry;
  const validation = validateAgentSpec(agent, capabilityMap);
  const nodesById = new Map(agent.nodes.map((node) => [node.id, node]));
  const incomingEdges = new Set(agent.edges.map((edge) => edge.to));
  const queue = agent.nodes.filter((node) => !incomingEdges.has(node.id)).map((node) => node.id);
  const completedNodeIds: string[] = [];
  const trace: string[] = [];
  const errors: string[] = [];
  const outputs = new Map<string, Record<string, unknown>>();
  const seen = new Set<string>();

  while (queue.length > 0) {
    const nodeId = queue.shift()!;
    if (seen.has(nodeId)) {
      continue;
    }
    seen.add(nodeId);

    const node = nodesById.get(nodeId);
    if (!node) {
      errors.push(`Unknown node queued for simulation: ${nodeId}`);
      continue;
    }

    const capability = getCapability(registry, node.capabilityId);
    if (!capability) {
      errors.push(`Missing capability at runtime: ${node.capabilityId}`);
      continue;
    }

    const input = Object.fromEntries(
      Object.entries(node.inputs).map(([key, binding]) => [key, resolveBinding(binding, initialInput, outputs)])
    );

    let runtimeOutput: Record<string, unknown> = capability.mockOutput;
    let failed = false;
    try {
      runtimeOutput = capability.simulate
        ? await capability.simulate(input, context)
        : capability.mockOutput;
      trace.push(`${node.id}:success`);
    } catch (error) {
      failed = true;
      runtimeOutput = {};
      trace.push(`${node.id}:failure`);
      errors.push(error instanceof Error ? error.message : String(error));
    }

    completedNodeIds.push(node.id);
    outputs.set(node.id, runtimeOutput);

    for (const edge of agent.edges.filter((candidate) => candidate.from === node.id)) {
      if (outgoingKindsForResult(runtimeOutput, failed).includes(edge.kind)) {
        queue.push(edge.to);
      }
    }
  }

  const finalNodeId = completedNodeIds[completedNodeIds.length - 1];
  const finalOutput = finalNodeId ? (outputs.get(finalNodeId) ?? {}) : {};

  return {
    valid: errors.length === 0 && validation.errors.length === 0 ? true : errors.length === 0,
    completedNodeIds,
    finalOutput,
    trace,
    errors
  };
};
