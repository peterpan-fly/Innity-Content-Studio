export const AI_PROVIDER_IDS = ["bedrock", "anthropic", "openai", "azure", "gemini", "mistral", "xai", "deepseek", "qwen", "openrouter", "other"] as const;
export type AiProviderId = (typeof AI_PROVIDER_IDS)[number];

export interface AiPlace {
  id: string;
  label: string;
  baseUrl: string;
  /** Said in place of the provider's own `where`. */
  where?: string;
}
export interface AiProvider {
  name: string;
  /** Which protocol it speaks. Claude always goes through Anthropic's own SDK. */
  speaks: "claude" | "responses" | "chat";
  /** True only when saved text stays in Malaysia, which is the product owner's choice for client data. */
  keptInMalaysia: boolean;
  /** Where client text is worked on and kept, from the provider's own page at `source`. */
  where: string;
  source?: string;
  /** A model name that existed on the day this was checked. Never used unless the admin picks it. */
  exampleModel?: string;
  /** Fixed addresses to choose from. The first is the default. */
  places?: AiPlace[];
  /**
   * Set when it can also make pictures. `models` are the names to look for in a key's own list, best
   * first. An empty list means the admin has to name the model.
   */
  images?: { models: string[]; source: string };
  /** The admin types the address, which must end in one of these. An empty list allows any public address. */
  address?: { hint: string; endsWith: string[] };
}
/** The day the facts below were read. Providers change these pages, so check again before signing a contract. */
export const AI_PROVIDERS_CHECKED = "2026-12-27";

export const AI_PROVIDERS: Record<AiProviderId, AiProvider> = {
  bedrock: {
    name: "Amazon Bedrock (Claude)", speaks: "claude", keptInMalaysia: true, exampleModel: "global.anthropic.claude-opus-5-6",
    where: "With the Malaysia region, saved text stays in Malaysia. A “global” model works on the text in other countries for a moment.",
    source: "https://aws.amazon.com/blogs/machine-learning/global-cross-region-inference-for-latest-anthropic-claude-opus-sonnet-and-haiku-models-on-amazon-bedrock-in-thailand-malaysia-singapore-indonesia-and-taiwan",
  },
  anthropic: {
    name: "Anthropic (Claude)", speaks: "claude", keptInMalaysia: false, exampleModel: "claude-opus-5-6",
    where: "Works on text in the United States or other countries, and keeps it in the United States.",
    source: "https://platform.claude.com/docs/en/manage-claude/data-residency",
  },
  openai: {
    name: "OpenAI (GPT)", speaks: "responses", keptInMalaysia: false, exampleModel: "gpt-6.3-astra",
    where: "Not tied to a country. Text is kept for up to 30 days to check for abuse, and isn't used for training unless you agree.",
    source: "https://developers.openai.com/api/docs/guides/data-residency.md",
    images: { models: ["gpt-image-2.6-flare", "gpt-image-2.5-flare", "gpt-image-2.6-sunburst", "gpt-image-2.5-sunburst"], source: "https://developers.openai.com/api/docs/guides/image-generation" },
    places: [
      { id: "global", label: "No fixed country", baseUrl: "https://api.openai.com/v1" },
      { id: "sg", label: "Singapore (your OpenAI project must be set to it)", baseUrl: "https://sg.api.openai.com/v1", where: "Kept in Singapore, but may be worked on in other countries. Your OpenAI project must be set to Singapore." },
      { id: "au", label: "Australia (your OpenAI project must be set to it)", baseUrl: "https://au.api.openai.com/v1", where: "Worked on and kept in Australia. Your OpenAI project must be set to Australia." },
      { id: "eu", label: "Europe (your OpenAI project must be set to it)", baseUrl: "https://eu.api.openai.com/v1", where: "Worked on and kept in Europe. Your OpenAI project must be set to Europe." },
    ],
  },
  azure: {
    name: "Microsoft Azure (GPT and others)", speaks: "responses", keptInMalaysia: false,
    where: "Depends on the Azure region and the kind of deployment you made. Check both in the Azure portal.",
    source: "https://learn.microsoft.com/en-us/azure/foundry/openai/api-version-lifecycle",
    images: { models: [], source: "https://learn.microsoft.com/azure/ai-services/openai/how-to/dall-e" },
    address: { hint: "https://your-resource.openai.azure.com/openai/v1", endsWith: [".openai.azure.com", ".services.ai.azure.com"] },
  },
  gemini: {
    name: "Google (Gemini)", speaks: "chat", keptInMalaysia: false,
    where: "May be kept for a short time in any country where Google has facilities. With a free key, Google uses the text to improve its products and people may read it. Use a paid key only.",
    source: "https://ai.google.dev/gemini-api/terms",
    images: { models: ["gemini-3.1-flash-image", "gemini-3-pro-image", "gemini-3.1-flash-lite-image"], source: "https://ai.google.dev/gemini-api/docs/generate-content/image-generation" },
    places: [{ id: "global", label: "No fixed country", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai" }],
  },
  mistral: {
    name: "Mistral", speaks: "chat", keptInMalaysia: false,
    where: "Mistral doesn't promise a country for its global address.",
    source: "https://docs.mistral.ai/inference/regional-inference",
    places: [
      { id: "global", label: "No fixed country", baseUrl: "https://api.mistral.ai/v1" },
      { id: "eu", label: "Europe", baseUrl: "https://api.eu.mistral.ai/v1", where: "Worked on in Europe. Account and billing details may be kept elsewhere." },
      { id: "us", label: "United States", baseUrl: "https://api.us.mistral.ai/v1", where: "Worked on in the United States. Account and billing details may be kept elsewhere." },
    ],
  },
  xai: {
    name: "xAI (Grok)", speaks: "responses", keptInMalaysia: false, exampleModel: "grok-4.7",
    where: "Not tied to a country. Text is kept for 30 days to check for abuse, and isn't used for training without permission.",
    source: "https://docs.grok.com/developers/faq/security",
    images: { models: ["grok-imagine-image-2.0"], source: "https://docs.grok.com/developers/rest-api-reference/inference/images.md" },
    places: [
      { id: "global", label: "No fixed country", baseUrl: "https://api.grok.com/v1" },
      { id: "us", label: "United States", baseUrl: "https://us.api.grok.com/v1", where: "Worked on and kept in the United States for 30 days. Costs 10% more." },
    ],
  },
  deepseek: {
    name: "DeepSeek", speaks: "chat", keptInMalaysia: false, exampleModel: "deepseek-v4-pro",
    where: "DeepSeek's privacy policy says it works on and keeps personal data in China, and that it may train on what people send. It doesn't clearly say whether that covers this kind of use. Ask DeepSeek before sending client text.",
    source: "https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html",
    places: [{ id: "global", label: "DeepSeek's own service", baseUrl: "https://api.deepseek.com" }],
  },
  qwen: {
    name: "Alibaba Cloud (Qwen)", speaks: "chat", keptInMalaysia: false,
    where: "The address decides the region, such as ap-southeast-1 for Singapore. Alibaba's setup page doesn't say where text is kept.",
    source: "https://www.alibabacloud.com/help/en/model-studio/compatibility-of-openai-with-dashscope",
    address: { hint: "https://your-workspace.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1", endsWith: [".maas.aliyuncs.com"] },
  },
  openrouter: {
    name: "OpenRouter (many models)", speaks: "chat", keptInMalaysia: false,
    where: "Passes text on to whichever company runs the model, so the country depends on that company. OpenRouter itself doesn't keep the text unless you agree.",
    source: "https://openrouter.ai/docs/faq",
    images: { models: ["openai/gpt-image-2", "google/gemini-2.5-flash-image"], source: "https://openrouter.ai/docs/api/api-reference/images/generate-an-image.md" },
    places: [
      { id: "global", label: "No fixed country", baseUrl: "https://openrouter.ai/api/v1" },
      { id: "eu", label: "Europe", baseUrl: "https://eu.openrouter.ai/api/v1", where: "Passed on only to companies running the model in Europe. Account and billing details may be kept in the United States." },
    ],
  },
  other: {
    name: "Another service that works like OpenAI", speaks: "chat", keptInMalaysia: false,
    where: "Ask the provider where it works on text, how long it keeps it and whether it trains on it.",
    images: { models: [], source: "https://developers.openai.com/api/reference/resources/images/methods/generate.md" },
    address: { hint: "https://ai.example.com/v1", endsWith: [] },
  },
};
export const placeOf = (provider: AiProviderId, place?: string) => { const all = AI_PROVIDERS[provider].places; return all?.find((p) => p.id === place) ?? all?.[0]; };
/** The providers that can make pictures. */
export const IMAGE_PROVIDER_IDS = AI_PROVIDER_IDS.filter((id) => AI_PROVIDERS[id].images);
