import type {
  AgentNode,
  AgentSpec,
  RegisteredCapability,
  ValidationReport
} from "./types.js";

const collectGraphNodes = (agent: AgentSpec): Map<string, AgentNode> =>
  new Map(agent.nodes.map((node) => [node.id, node]));

const detectCycle = (agent: AgentSpec): boolean => {
  const adjacency = new Map<string, string[]>();
  for (const node of agent.nodes) {
    adjacency.set(node.id, []);
  }
  for (const edge of agent.edges) {
    adjacency.get(edge.from)?.push(edge.to);
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();

  const dfs = (nodeId: string): boolean => {
    if (visiting.has(nodeId)) {
      return true;
    }
    if (visited.has(nodeId)) {
      return false;
    }

    visiting.add(nodeId);
    for (const next of adjacency.get(nodeId) ?? []) {
      if (dfs(next)) {
        return true;
      }
    }
    visiting.delete(nodeId);
    visited.add(nodeId);
    return false;
  };

  return agent.nodes.some((node) => dfs(node.id));
};

const validateRequiredBindings = (
  node: AgentNode,
  capability: RegisteredCapability,
  errors: string[]
) => {
  for (const property of capability.inputSchema.required ?? []) {
    if (!node.inputs[property]) {
      errors.push(`Node ${node.id} is missing required input binding: ${property}`);
    }
  }
};

export const validateAgentSpec = (
  agent: AgentSpec,
  capabilities: Map<string, RegisteredCapability>
): ValidationReport => {
  const errors: string[] = [];
  const warnings: string[] = [];
  const suggestedFixes: string[] = [];
  const nodesById = collectGraphNodes(agent);

  for (const node of agent.nodes) {
    const capability = capabilities.get(node.capabilityId);
    if (!capability) {
      errors.push(`Unknown capability referenced by node ${node.id}: ${node.capabilityId}`);
      continue;
    }

    validateRequiredBindings(node, capability, errors);

    const denied = capability.permissions.grants.filter((permission) =>
      agent.policy.deniedPermissions.includes(permission)
    );
    if (denied.length > 0) {
      errors.push(`Node ${node.id} requires denied permission: ${denied.join(", ")}`);
    }

    for (const binding of Object.values(node.inputs)) {
      if (binding.kind === "node" && !nodesById.has(binding.nodeId)) {
        errors.push(`Node ${node.id} references unknown source node: ${binding.nodeId}`);
      }
    }
  }

  if (detectCycle(agent)) {
    errors.push("Cycle detected in agent control graph");
  }

  for (const edge of agent.edges) {
    const source = nodesById.get(edge.from);
    const target = nodesById.get(edge.to);
    if (!source || !target) {
      errors.push(`Edge ${edge.from} -> ${edge.to} points to an unknown node`);
      continue;
    }

    const sourceCapability = capabilities.get(source.capabilityId);
    const targetCapability = capabilities.get(target.capabilityId);
    if (!sourceCapability || !targetCapability) {
      continue;
    }

    const sourceAllowed = sourceCapability.allowedNext ?? [];
    const targetAllowed = targetCapability.allowedPrevious ?? [];
    if (!sourceAllowed.includes(target.capabilityId) || !targetAllowed.includes(source.capabilityId)) {
      errors.push(
        `Illegal transition from ${source.capabilityId} to ${target.capabilityId} on edge ${edge.from} -> ${edge.to}`
      );
    }
  }

  if (errors.length > 0) {
    suggestedFixes.push("Review capability transitions and required bindings in the Agent IR.");
  }

  if (agent.nodes.length === 0) {
    warnings.push("Agent has no nodes and cannot execute.");
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    suggestedFixes
  };
};
