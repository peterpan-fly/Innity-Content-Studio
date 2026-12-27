import Anthropic from "@anthropic-ai/sdk";
import type { AiConfig } from "./config.ts";
import { ModelError, createModel, type Model } from "./model.ts";
import { listOpenModels, probe } from "./open-model.ts";

const attempt = async (model: Model) => {
  const { output, made } = await model.ask(probe);
  if (!output.ready || !output.word.toLowerCase().includes("kopi")) throw new ModelError("unusable", "The AI service answered, but not what was asked. Choose a stronger model.");
  return made;
};
/**
 * Asks one tiny question, which costs a fraction of a cent. No client text is sent. Services that
 * can't hold an answer to a schema are asked again for plain JSON, and what worked is kept.
 */
export async function checkAi(config: AiConfig, send?: typeof fetch): Promise<AiConfig> {
  if (!config.baseUrl) {
    await attempt(createModel(config, send));
    return config;
  }
  try {
    await attempt(createModel({ ...config, shape: "schema" }, send));
    return { ...config, shape: "schema" };
  } catch (first) {
    // A wrong key or a busy service fails the same way twice. Only a refused or misread shape is worth another try.
    if (!(first instanceof ModelError) || !(first.kind === "unusable" || first.unaccepted)) throw first;
    await attempt(createModel({ ...config, shape: "json" }, send));
    return { ...config, shape: "json" };
  }
}

/** The models a key can use, or null when the provider has no such list. */
export async function listAiModels(config: Omit<AiConfig, "model">, send?: typeof fetch): Promise<string[] | null> {
  if (config.provider === "bedrock" || config.provider === "recorded") return null;
  if (config.baseUrl) return listOpenModels({ baseUrl: config.baseUrl, apiKey: config.apiKey ?? "" }, send);
  try {
    const names: string[] = [];
    for await (const m of new Anthropic({ apiKey: config.apiKey, maxRetries: 1, timeout: 20_000 }).models.list()) names.push(m.id);
    return names;
  } catch {
    throw new ModelError("setup", "Anthropic didn't accept this key.");
  }
}
