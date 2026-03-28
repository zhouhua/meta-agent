import type { ModelPlugin } from "./types.js";

const cloneModel = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export class ModelRegistry {
  private readonly models = new Map<string, ModelPlugin>();

  register(model: ModelPlugin): void {
    if (this.models.has(model.id)) {
      throw new Error(`Duplicate model id: ${model.id}`);
    }
    this.models.set(model.id, model);
  }

  get(id: string): ModelPlugin | undefined {
    return this.models.get(id);
  }

  list(): Array<Pick<ModelPlugin, "id" | "name" | "description">> {
    return Array.from(this.models.values(), (model) => cloneModel({
      id: model.id,
      name: model.name,
      description: model.description
    }));
  }
}
