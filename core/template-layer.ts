import { CapabilityRegistry } from "./capability-registry.js";
import type { TemplateSpec } from "./types.js";

const cloneTemplate = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export class TemplateCatalog {
  private readonly templates = new Map<string, TemplateSpec>();

  constructor(private readonly registry: CapabilityRegistry) {}

  register(template: TemplateSpec): void {
    for (const node of template.defaultAgent.nodes) {
      if (!this.registry.get(node.capabilityId)) {
        throw new Error(`Unknown capability in template ${template.id}: ${node.capabilityId}`);
      }
    }

    this.templates.set(template.id, cloneTemplate(template));
  }

  list(): TemplateSpec[] {
    return Array.from(this.templates.values(), (template) => cloneTemplate(template));
  }

  get(id: string): TemplateSpec | undefined {
    const template = this.templates.get(id);
    return template ? cloneTemplate(template) : undefined;
  }

  findBestMatch(text: string): TemplateSpec | undefined {
    const normalized = text.toLowerCase();

    const scored = this.list()
      .map((template) => ({
        template,
        score: template.goalKeywords.reduce(
          (total, keyword) => total + (normalized.includes(keyword.toLowerCase()) ? 1 : 0),
          0
        )
      }))
      .sort((left, right) => right.score - left.score);

    return scored[0]?.score ? scored[0].template : this.list()[0];
  }
}
