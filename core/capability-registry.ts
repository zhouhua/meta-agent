import type { CapabilitySpec, RegisteredCapability } from "./types.js";

const cloneCapability = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export class CapabilityRegistry {
  private readonly capabilities = new Map<string, RegisteredCapability>();

  register(capability: RegisteredCapability): void {
    if (this.capabilities.has(capability.id)) {
      throw new Error(`Duplicate capability id: ${capability.id}`);
    }

    const required = capability.requires ?? [];
    for (const dependency of required) {
      if (!this.capabilities.has(dependency)) {
        throw new Error(`Missing dependency for capability ${capability.id}: ${dependency}`);
      }
    }

    const overlap = capability.permissions.grants.filter((permission) =>
      capability.permissions.denies.includes(permission)
    );
    if (overlap.length > 0) {
      throw new Error(`Conflicting permissions in capability ${capability.id}: ${overlap.join(", ")}`);
    }

    this.capabilities.set(capability.id, capability);
  }

  get(id: string): CapabilitySpec | undefined {
    const capability = this.capabilities.get(id);
    if (!capability) {
      return undefined;
    }
    return cloneCapability(capability);
  }

  getRuntime(id: string): RegisteredCapability | undefined {
    return this.capabilities.get(id);
  }

  list(): CapabilitySpec[] {
    return Array.from(this.capabilities.values(), (capability) => cloneCapability(capability));
  }

  asMap(): Map<string, RegisteredCapability> {
    return new Map(this.capabilities.entries());
  }
}
