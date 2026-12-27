import type { Ask, Model } from "./model.ts";

/**
 * Fixed answers for the made-up brand in fixtures/site, so tests run without a network, a key or a
 * bill. Some answers are wrong on purpose: the checks in code have to catch them.
 */
const PROFILE = {
  evidence: [
    { type: "price", statement: "Ten drip bags cost RM 28", quote: "Ten drip bags for RM 28.", page: 0 },
    { type: "feature", statement: "Each bag holds 12 g of ground coffee", quote: "Each bag holds 12 g of ground coffee.", page: 0 },
    { type: "stat", statement: "The coffee comes from 14 farms", quote: "We buy from 14 farms in Sabah and Johor.", page: 0 },
    { type: "feature", statement: "Roasted in Ipoh every Tuesday", quote: "We roast in Ipoh every Tuesday and send it out the next day.", page: 0 },
    // Not on the website.
    { type: "award", statement: "Best coffee in Malaysia 2026", quote: "Voted best coffee in Malaysia 2026.", page: 0 },
    // On the website, but the statement adds a number.
    { type: "stat", statement: "Ready in 3 minutes with 99% less mess", quote: "Hang it on the cup, pour hot water and wait three minutes.", page: 0 },
  ],
  tagline: "Slow coffee for quick mornings",
  tone: "Short, warm sentences that say exactly what happens and when.",
  legalText: "Serve hot. Contains caffeine.",
  sellsRegulatedHealthProducts: false,
  valueProps: ["Roasted in Ipoh and sent out the next day", "Voted number one by 5,000 customers"],
  competitors: [],
  products: [
    {
      name: "Lintang Drip Bags", description: "Ground coffee in a bag that hangs on the cup, so all it needs is hot water.", keywords: ["drip bag", "drip coffee", "kopi", "coffee"], evidence: [0, 1, 4],
      angles: [
        { label: "No machine", line: "A proper cup with nothing to plug in.", hypothesis: "People at work want good coffee without equipment." },
        { label: "Fresh from Ipoh", line: "Roasted in Ipoh and on its way the next day.", hypothesis: "A named place and day makes freshness believable." },
        { label: "One cup at a time", line: "Open one bag, make one cup, keep the rest fresh.", hypothesis: "Single servings suit people who drink alone." },
      ],
      benefits: [{ title: "Nothing to plug in", text: "The bag hangs on the cup you already have." }, { title: "Roasted in Ipoh", text: "Each batch goes out the day after roasting." }, { title: "Trusted by 5,000 customers", text: "They can't all be wrong." }],
      steps: [{ title: "Hang", text: "Open the bag and hang it on your cup." }, { title: "Pour", text: "Pour hot water slowly." }, { title: "Wait", text: "Give it a few minutes, then drink." }],
    },
  ],
};
const BRIEF = {
  productId: "lintang-drip-bags", headline: "Good coffee at your desk", subhead: "Hang a bag on the cup, pour hot water, and that is the whole job.", hook: "Still drinking the office instant?",
  answer: "Yes. A drip bag is ground coffee in a paper filter that hangs on the rim of your cup, so you only need hot water. Lintang Drip Bags are roasted in Ipoh and sealed one by one, which keeps each cup fresh until you open it. Pour slowly, wait a few minutes, lift the bag out and drink.",
  angles: PROFILE.products[0]!.angles,
};
const post = (caption: string, more = {}) => ({ caption, hashtags: ["#KopiLintang", "#DripCoffee"], ...more });
const script = { hook: "Still drinking the office instant?", caption: "Hang, pour, wait. That's it.", scenes: [{ seconds: 3, shot: "A tired office mug", onScreen: "Office instant?", spoken: "Still drinking the office instant?" }, { seconds: 5, shot: "The bag hangs on the cup", onScreen: "Hang and pour", spoken: "Hang the bag, pour hot water." }, { seconds: 4, shot: "Steam over the cup", onScreen: "Roasted in Ipoh", spoken: "Roasted in Ipoh." }] };
const WRITTEN: Record<string, unknown> = {
  landing_page: {
    headline: BRIEF.headline, subhead: BRIEF.subhead, button: "See the range", benefitsTitle: "Why people keep a box at work", benefits: PROFILE.products[0]!.benefits.slice(0, 2).concat({ title: "Ten to a box", text: "Ten drip bags for RM 28." }), stepsTitle: "How to make it", steps: PROFILE.products[0]!.steps,
    questionsTitle: "Good to know", questions: [{ title: "How much coffee is in a bag?", text: "Each bag holds 12 g of ground coffee." }, { title: "Do I need a machine?", text: "No. Hot water and a cup are enough." }, { title: "Where is it roasted?", text: "In Ipoh, every Tuesday." }], closing: "Order your first box",
  },
  google_ads: { headlines: ["Good Coffee at Your Desk", "Lintang Drip Bags", "Roasted in Ipoh", "Order Your First Box"], descriptions: ["Hang a bag on the cup, pour hot water and wait. Nothing to plug in.", "Ten drip bags for RM 28. Roasted in Ipoh and sent out the next day."] },
  meta_ads: { primaryText: "Still drinking the office instant? Hang a bag on your cup and pour.", headline: "Good coffee at your desk", description: "Order your first box" },
  x_ads: { text: "Still drinking the office instant? Hang a bag on your cup, pour hot water and wait.", cardTitle: "Good coffee at your desk" },
  chatgpt_ads: { title: "Lintang Drip Bags", body: "Coffee roasted in Ipoh that needs only a cup and hot water.", contextHint: "People asking how to make good coffee at work without a machine." },
  xhs_ads: { title: "办公室也能喝好咖啡", body: "挂在杯子上，倒热水，等几分钟就好。怡保烘焙。" },
  tiktok_ads: script, tiktok: script,
  instagram: post("Still drinking the office instant?\n\nHang, pour, wait.", { slides: ["Still drinking the office instant?", "Hang the bag on your cup", "Pour hot water slowly", "Order your first box"] }),
  xhs: { caption: "上班也想喝好一点的咖啡。挂在杯子上，倒热水，等几分钟就好。怡保烘焙。", title: "办公室也能喝好咖啡", hashtags: ["#挂耳咖啡", "#马来西亚"] },
  facebook: post("Still drinking the office instant? Hang a bag on your cup and pour."), x: post("Still drinking the office instant? Hang a bag on your cup and pour."),
  linkedin: post("Meeting rooms deserve better than instant. Hang a bag on the cup, pour, and carry on."), threads: post("What's in your office mug right now?"),
};

type Input = Record<string, unknown> & { channel?: string; versionsWanted?: number; problems?: string[]; current?: Record<string, unknown>; request?: string; pages?: { page: number; text: string }[] };
function answer(id: string, input: Input): unknown {
  if (id === "brand-analyst") {
    const pageOf = (quote: string) => input.pages!.find((p) => p.text.includes(quote))?.page ?? 1;
    return { ...PROFILE, evidence: PROFILE.evidence.map((e) => ({ ...e, page: pageOf(e.quote) })) };
  }
  if (id === "strategist") return BRIEF;
  if (id === "editor") {
    const wanted = input.request!.match(/headline to (.+)$/i)?.[1];
    return wanted ? { content: { ...input.current, headline: wanted }, changed: true, reply: "I changed the headline." } : { content: input.current, changed: false, reply: "I can't show that without a source for it." };
  }
  const content = WRITTEN[input.channel!];
  return {
    versions: Array.from({ length: input.versionsWanted! }, (_, i) => ({
      hypothesis: BRIEF.angles[i % 3]!.hypothesis,
      // The first Meta answer is too long and makes a claim, so every run exercises one repair.
      content: input.channel === "meta_ads" && !input.problems ? { ...(content as object), headline: "The number one coffee in every office in Malaysia this year" } : content,
    })),
  };
}
export const recorded: Model = {
  ask: async <T>({ prompt, input, schema }: Ask<T>) => ({
    output: schema.parse(structuredClone(answer(prompt.id, input as Input))),
    made: { prompt: `${prompt.id}@${prompt.version}`, model: "recorded", inputTokens: 1000, outputTokens: 200, costUsd: null, ms: 1 },
  }),
};
