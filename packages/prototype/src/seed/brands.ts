import type { Block, Brand, PackBrief, Product } from "../types.ts";
import type { Channel, Evidence, SourceKind } from "@ics/schemas";

type Ev = Pick<Evidence, "type" | "statement" | "quote"> & { id: string; url: string; ageDays?: number };
interface SeedUnit {
  id: string;
  kind: SourceKind;
  name: string;
  text?: string;
  product: string;
  locale?: string;
  volume?: number;
  brief?: PackBrief;
}
interface SeedCampaign {
  id: string;
  name: string;
  goal: string;
  input: string;
  platform?: string;
  channels: Channel[];
  offer: string;
  units: SeedUnit[];
}
export interface SeedBrand {
  slug: string;
  id: string;
  name: string;
  website: string;
  mode: "managed" | "self_service";
  brand: Pick<Brand, "tagline" | "tone" | "headingFont" | "valueProps" | "competitors" | "bannedWords" | "disclaimer" | "theme"> & { products: Product[] };
  regulated: boolean;
  evidence: Ev[];
  base: { name: string; blocks: Block[] };
  campaigns: SeedCampaign[];
  notes: string[];
}

const NUTRA = "https://www.nutraingredients.com/Article/2022/02/07/Korea-and-Japan-inspiration-Malaysia-s-Flavettes-formulates-popular-beauty-from-within-ingredients-into-effervescent-tablets/";
const DOC = "https://www.doctoroncall.com.my/medicine/en/";
const POH = "https://www.pohwah.com/products/eyeglo-eye-drops-regular-plus-relief-moist-10mlx12-";
const BT = "https://www.businesstoday.com.my/2022/09/27/duopharma-biotech-to-distribute-iroro-halal-certified-anti-hair-loss-products-in-malaysia/";
const CB = "https://codeblue.galencentre.org/2024/01/duopharma-biotech-brings-iroro-range-to-australia-with-tepanouits/";

const page = (b: { hero: [string, string, string]; benefits: string; proof: { title: string; text: string }[]; steps: string; faq: { title: string; text: string }[]; cta: string; button: string; legal: string }, p: Product): Block[] => [
  { id: "hero", type: "hero", locked: false, data: { headline: b.hero[0], subhead: b.hero[1], cta: b.hero[2] } },
  { id: "benefits", type: "benefits", locked: false, data: { title: b.benefits, items: p.benefits } },
  { id: "proof", type: "proof", locked: true, data: { title: "What we can show you", items: b.proof } },
  { id: "steps", type: "steps", locked: false, data: { title: b.steps, items: p.steps } },
  { id: "faq", type: "faq", locked: false, data: { title: "Good to know", items: b.faq } },
  { id: "cta", type: "cta", locked: false, data: { headline: b.cta, cta: b.button } },
  { id: "legal", type: "legal", locked: true, data: { text: b.legal } },
];

// ---------------------------------------------------------------- Flavettes
const glow: Product = {
  id: "glow", name: "Flavettes Effervescent Glow", description: "A fizzy daily drink with vitamin C, L-glutathione and vitamin E.",
  keywords: ["glow", "skin", "dull", "glutathione", "bright", "radian", "kulit", "皮肤", "谷胱甘肽"], evidenceIds: ["f1", "f5", "f6"],
  angles: [
    { label: "The one-minute habit", line: "One tablet, one glass of water, and your skin routine starts before breakfast.", hypothesis: "Busy people respond to ease more than to ingredients." },
    { label: "Know what's inside", line: "Vitamin C, L-glutathione and vitamin E, together in one fizzy glass.", hypothesis: "Ingredient-aware shoppers want names, not adjectives." },
    { label: "Skincare you can drink", line: "You look after your skin at night. This is the part you do in the morning.", hypothesis: "Adding to an existing routine feels easier than starting one." },
  ],
  benefits: [
    { title: "Three ingredients, one glass", text: "Vitamin C, L-glutathione and vitamin E in a single tablet." },
    { title: "Made to fizz", text: "Drop it in water and drink it. There is nothing to swallow whole." },
    { title: "Easy to find", text: "On the shelf at Watsons, Guardian and Caring, and online at Shopee and Lazada." },
  ],
  steps: [
    { title: "Drop", text: "Put a tablet in a glass of water." },
    { title: "Wait for the fizz", text: "Let it dissolve completely." },
    { title: "Drink", text: "Follow the serving on the pack." },
  ],
  xhs: { title: "早上一杯泡腾片，护肤从喝水开始", body: "赶着出门的早晨，很难再多做一步护肤。\n\n把 Flavettes Glow 泡腾片放进水里，等它溶解，喝完就可以出门。\n\n里面有什么？\n· 维生素C\n· 谷胱甘肽\n· 维生素E\n\n每天的份量请看包装说明。怀孕、哺乳或正在服药，先问药剂师。\n\n在屈臣氏、Guardian 都找得到，搜「Flavettes Glow」就可以。" },
  ms: { headline: "Segelas setiap pagi untuk rutin kulit anda", subhead: "Vitamin C, L-glutathione dan vitamin E dalam satu tablet larut.", line: "Satu tablet, segelas air, dan rutin pagi anda bermula.", offer: "Cari Flavettes berdekatan anda",
    page: {
      cta: "Cari kedai", benefitsTitle: "Kenapa ramai simpan satu tiub di dapur",
      benefits: [{ title: "Tiga bahan, satu gelas", text: "Vitamin C, L-glutathione dan vitamin E dalam satu tablet." }, { title: "Larut dan minum", text: "Masukkan ke dalam air dan minum. Tak perlu telan tablet besar." }, { title: "Mudah dicari", text: "Di Watsons, Guardian dan Caring, serta di Shopee dan Lazada." }],
      stepsTitle: "Tiga langkah mudah", steps: [{ title: "Masukkan", text: "Letak satu tablet dalam segelas air." }, { title: "Tunggu", text: "Biar tablet larut sepenuhnya." }, { title: "Minum", text: "Ikut hidangan pada label." }],
    } },
};
const hdrate: Product = {
  id: "hdrate", name: "Flavettes Effervescent H-DRATE", description: "A fizzy drink with hyaluronic acid, rice-derived ceramide and vitamin C.",
  keywords: ["hydrat", "dry", "air-con", "aircon", "hyaluronic", "ceramide", "kering", "补水", "干"], evidenceIds: ["f3", "f5"],
  angles: [
    { label: "For cold offices", line: "Eight hours of air-con is hard on your skin. Your water bottle can do more.", hypothesis: "A specific place makes the need feel real." },
    { label: "Hydration, by name", line: "Hyaluronic acid and rice-derived ceramide, with vitamin C.", hypothesis: "People who read serum labels recognise these two." },
    { label: "Make water interesting", line: "You keep meaning to drink more water. Give it some fizz.", hypothesis: "The habit people already want carries the product." },
  ],
  benefits: [
    { title: "Names you know from serums", text: "Hyaluronic acid and rice-derived ceramide, with vitamin C." },
    { title: "Fits your desk", text: "A tube, a glass and some water." },
    { title: "Easy to find", text: "At Watsons, Guardian and Caring, and online at Shopee and Lazada." },
  ],
  steps: glow.steps, 
  xhs: { title: "冷气房坐一天，水里可以加点什么", body: "办公室冷气从早开到晚，水喝了几杯还是觉得干。\n\nFlavettes H-DRATE 泡腾片的成分：\n· 透明质酸\n· 米源神经酰胺\n· 维生素C\n\n丢进水里等气泡消失就能喝。份量看包装说明。\n\n想找的话，搜「Flavettes H-DRATE」。" },
  ms: { headline: "Pejabat sejuk, kulit kering?", subhead: "Asid hialuronik, seramida beras dan vitamin C dalam satu tablet larut." },
};
const vitc: Product = {
  id: "vitc", name: "Flavettes Vitamin C 1000mg", description: "Effervescent vitamin C 1000mg in orange or passion fruit.",
  keywords: ["vitamin c", "1000mg", "orange", "effervescent", "vitamin", "维生素", "维他命"], evidenceIds: ["f4", "f5"],
  angles: [
    { label: "Your daily C", line: "Vitamin C 1000mg in one fizzy glass. Orange or passion fruit.", hypothesis: "A clear number helps people compare on the shelf." },
    { label: "Pick a flavour", line: "Orange if you like the classic. Passion fruit if you don't.", hypothesis: "A small choice is easier than a yes or no." },
    { label: "No water-and-pill moment", line: "If you put off big tablets, drink your vitamin C instead.", hypothesis: "Format is the real barrier for some buyers." },
  ],
  benefits: [
    { title: "Vitamin C 1000mg", text: "In each effervescent tablet." },
    { title: "Two flavours", text: "Orange and passion fruit." },
    { title: "Easy to find", text: "At Watsons, Guardian and Caring, and online at Shopee and Lazada." },
  ],
  steps: glow.steps,
  xhs: { title: "不爱吞药片？维C可以用喝的", body: "大颗的维C片总是拿起来又放下。\n\n泡腾片就简单多了：放进水里，等它溶解，喝掉。\n\nFlavettes 维生素C 1000mg，有橙味和百香果味。\n\n每天的份量请看包装，不要超过建议量。\n\n搜「Flavettes 维C泡腾片」就能找到。" },
  ms: { headline: "Vitamin C harian anda, dalam segelas air", subhead: "Vitamin C 1000mg. Perisa oren atau markisa.", line: "Vitamin C 1000mg dalam segelas air. Pilih oren atau markisa.", offer: "Cari Flavettes berdekatan anda" },
};

// ---------------------------------------------------------------- Champs
const omega: Product = {
  id: "omega", name: "Champs Multivitamin with Omega-3", description: "A fruity chewable with vitamins A, B, C, D and E, plus omega-3 fish oil 62.5mg.",
  keywords: ["omega", "multivitamin", "picky", "eater", "school", "sekolah", "makan", "挑食", "综合", "fish oil"], evidenceIds: ["c1", "c2", "c4"],
  angles: [
    { label: "The picky-eater morning", line: "Some mornings it's three bites of toast and out the door. This one gets eaten.", hypothesis: "Parents act on the moment, not on nutrition charts." },
    { label: "One chew, clearly labelled", line: "Vitamins A, B, C, D and E with omega-3, and the amounts are on the label.", hypothesis: "Careful parents want to check before they buy." },
    { label: "Part of the school run", line: "Shoes, bag, water bottle, Champs. Done.", hypothesis: "Joining an existing checklist builds the habit." },
  ],
  benefits: [
    { title: "One fruity chew", text: "A chewable tablet, so there is nothing for your child to swallow whole." },
    { title: "Vitamins and omega-3 together", text: "Vitamins A, B, C, D and E, with omega-3 fish oil 62.5mg." },
    { title: "Serving by age", text: "The pack gives a serving for ages 4 to 8 and another for ages 9 to 12." },
  ],
  steps: [
    { title: "Check the age", text: "Find your child's age group on the label." },
    { title: "Give it with a meal", text: "The label says when to give it." },
    { title: "Keep it out of reach", text: "Children should take it with an adult nearby." },
  ],
  xhs: { title: "挑食娃的早餐桌，妈妈可以轻松一点", body: "早餐只吃三口就要出门，这种早上很多家庭都有。\n\nChamps 综合维他命加 Omega-3 是水果味的咀嚼片：\n· 维他命 A、B、C、D、E\n· Omega-3 鱼油 62.5mg\n\n4到8岁和9到12岁的份量不一样，请看包装。\n\n维他命不能代替正餐。孩子有健康状况或正在吃药，先问医生。\n\n搜「Champs 儿童综合维他命」。" },
  ms: { headline: "Untuk pagi yang sentiasa kelam-kabut", subhead: "Tablet kunyah perisa buah dengan vitamin A, B, C, D, E dan omega-3.", line: "Kasut, beg, botol air, Champs. Siap.", offer: "Cari Champs berdekatan anda",
    page: {
      cta: "Cari kedai", benefitsTitle: "Apa yang ada dalam botol",
      benefits: [{ title: "Sebiji tablet kunyah", text: "Perisa buah, jadi anak tak perlu telan tablet." }, { title: "Vitamin dan omega-3 bersama", text: "Vitamin A, B, C, D dan E dengan minyak ikan omega-3 62.5mg." }, { title: "Hidangan ikut umur", text: "Label memberi hidangan untuk umur 4 hingga 8 dan 9 hingga 12 tahun." }],
      stepsTitle: "Cara memberi", steps: [{ title: "Semak umur", text: "Cari kumpulan umur anak pada label." }, { title: "Beri bersama makanan", text: "Label memberitahu masa yang sesuai." }, { title: "Simpan dengan selamat", text: "Jauhkan daripada kanak-kanak. Awasi anak semasa makan." }],
    } },
};
const champsC: Product = {
  id: "champsc", name: "Champs Vitamin C 100mg", description: "Chewable vitamin C 100mg for children, in blackcurrant, orange and strawberry.",
  keywords: ["vitamin c", "strawberry", "blackcurrant", "orange", "flavour", "chewable", "维他命c", "维生素c"], evidenceIds: ["c3", "c4"],
  angles: [
    { label: "Let them choose", line: "Blackcurrant, orange or strawberry. Let your child pick this one.", hypothesis: "A child who chooses is a child who agrees." },
    { label: "Simple vitamin C", line: "Vitamin C 100mg in a chewable tablet. That's the whole idea.", hypothesis: "Some parents want one nutrient, not twelve." },
    { label: "The family-size bottle", line: "One bottle, 100 tablets, and one less thing on the shopping list.", hypothesis: "Pack size matters to families with more than one child." },
  ],
  benefits: [
    { title: "Vitamin C 100mg", text: "In each chewable tablet." },
    { title: "Three flavours", text: "Blackcurrant, orange and strawberry." },
    { title: "100 tablets", text: "In each bottle." },
  ],
  steps: omega.steps,
  xhs: { title: "让孩子自己选口味的维他命C", body: "与其追着喂，不如让孩子自己选。\n\nChamps 维他命C咀嚼片有三种口味：黑加仑、橙子、草莓。\n每片含维他命C 100mg。\n\n份量请看包装，不要当糖果吃，放在孩子拿不到的地方。\n\n搜「Champs 维他命C」。" },
  ms: { headline: "Biar si kecil pilih perisa sendiri", subhead: "Vitamin C 100mg. Perisa blackcurrant, oren dan strawberi." },
};

// ---------------------------------------------------------------- Eyeglo
const drop = (id: string, name: string, use: string, zh: string, zhUse: string, keywords: string[], ev: string[], lines: [string, string, string], ms: Product["ms"]): Product => ({
  id, name, description: `${use}. In a 10ml bottle.`, keywords, evidenceIds: ev,
  angles: [
    { label: "The moment it happens", line: lines[0], hypothesis: "Naming the moment beats naming the condition." },
    { label: "Pick the right one", line: lines[1], hypothesis: "Shoppers are unsure which bottle is theirs." },
    { label: "Within reach", line: lines[2], hypothesis: "People buy when they picture where it will sit." },
  ],
  benefits: [
    { title: use, text: `${name} is one of four Eyeglo drops, each made for a different need.` },
    { title: "10ml bottle", text: "Small enough for a desk drawer, a handbag or a glovebox." },
    { title: "Fresh when you need it", text: "Write the date on the bottle and discard it 4 weeks after opening." },
  ],
  steps: [
    { title: "Wash your hands", text: "Keep the tip away from your eye and your fingers." },
    { title: "Follow the label", text: "It gives the number of drops and how often." },
    { title: "Still bothering you?", text: "Stop and see a doctor or optometrist." },
  ],
  xhs: { title: zh, body: `${zhUse}\n\nEyeglo 有四款眼药水，用途不一样，买之前先看清楚：\n· Regular：清洁、舒缓\n· Plus：眼睛疲劳\n· Relief：酸痛、流泪\n· Moist：干涩\n\n开封后4周内用完。用量请看说明书。\n情况没有好转，请看医生或验光师。\n\n搜「Eyeglo 眼药水」。` },
  ms,
});
const moist = drop("moist", "Eyeglo Moist", "Moisturises dry and dull eyes", "冷气房里眼睛干，先看清楚这四款", "冷气房坐久了，眼睛干干的。", ["dry", "air-con", "aircon", "contact", "moist", "kering", "干"], ["y4", "y5", "y6"],
  ["Third meeting, full air-con, and you've blinked twice.", "Dry and dull? That's the one marked Moist.", "Keep one by the monitor and one in the car."], { headline: "Mata kering di pejabat berhawa dingin?", subhead: "Eyeglo Moist melembapkan mata yang kering dan kusam." });
const plus = drop("plus", "Eyeglo Plus", "Comforts strained and tired eyes", "盯屏幕一整天，眼睛累了怎么办", "屏幕看了一整天，眼睛又累又酸。", ["tired", "strain", "screen", "gaming", "computer", "phone", "penat", "疲劳", "屏幕"], ["y2", "y5", "y6"],
  ["Six tabs, two screens, one pair of eyes.", "Strained and tired? That's the one marked Plus.", "For the drawer you open every afternoon."], { headline: "Seharian menatap skrin?", subhead: "Eyeglo Plus melegakan mata yang penat dan tegang." });
const relief = drop("relief", "Eyeglo Relief", "Relieves sore, swollen and watery eyes", "眼睛酸痛流泪，别选错眼药水", "眼睛酸酸的，还一直流泪。", ["sore", "swollen", "watery", "haze", "dust", "berair", "流泪", "酸"], ["y3", "y5", "y6"],
  ["Your eyes are watering, and it isn't the film.", "Sore, swollen, watery? That's the one marked Relief.", "Keep a bottle ready before haze season, not during it."], { headline: "Mata pedih dan berair?", subhead: "Eyeglo Relief melegakan mata yang sakit, bengkak dan berair." });

// ---------------------------------------------------------------- Iroro
const shampoo: Product = {
  id: "shampoo", name: "Iroro Nutreatment Shampoo", description: "A halal-certified shampoo from the Healthy Hair Growth range, with one formula for men and one for women.",
  keywords: ["shampoo", "scalp", "oily", "men", "women", "syampu", "hijab", "halal", "wash", "头皮", "洗发"], evidenceIds: ["i1", "i2", "i3", "i4"],
  angles: [
    { label: "Start at the scalp", line: "You choose skincare for your skin. Your scalp is skin too.", hypothesis: "A familiar idea moved to a new place feels obvious." },
    { label: "Halal-certified", line: "A halal-certified range developed in South Korea and formulated for Malaysia.", hypothesis: "Certification settles the first question for many shoppers." },
    { label: "His and hers", line: "One formula for men, one for women, and no more sharing the wrong bottle.", hypothesis: "A gentle joke opens the door for couples." },
  ],
  benefits: [
    { title: "Made for the scalp first", text: "In a two-week study, participants showed cleaner scalp pores and more moisture." },
    { title: "Halal-certified", text: "The whole range is halal-certified and formulated for Malaysia." },
    { title: "Four products that work together", text: "Shampoo for men, shampoo for women, treatment and serum." },
  ],
  steps: [
    { title: "Wash", text: "Massage the shampoo into your scalp, then rinse." },
    { title: "Treat", text: "Follow with the treatment through the lengths." },
    { title: "Finish", text: "Apply the serum to the scalp." },
  ],
  xhs: { title: "护肤那么认真，头皮呢？", body: "脸上用好几瓶，头皮却只有一瓶洗发水。\n\nIroro Nutreatment 系列来自韩国，有清真认证，一共四款：\n· 男士洗发水\n· 女士洗发水\n· 护发素\n· 精华\n\n先洗头皮，再护发尾，最后上精华。\n\n想了解更多，搜「Iroro Nutreatment」。" },
  ms: { headline: "Kulit kepala juga perlukan penjagaan", subhead: "Rangkaian bersijil halal dari Korea Selatan, diformulasi untuk Malaysia." },
};
const serum: Product = {
  id: "serum", name: "Iroro Nutreatment Serum", description: "A leave-on scalp serum from the halal-certified Healthy Hair Growth range.",
  keywords: ["serum", "thin", "hair fall", "gugur", "growth", "stem cell", "掉发", "精华", "treatment"], evidenceIds: ["i1", "i3", "i5"],
  angles: [
    { label: "The last step", line: "Shampoo rinses out. The serum stays on.", hypothesis: "A plain contrast explains the product in one line." },
    { label: "The science, simply", line: "Developed by SCM Lifescience, a South Korean stem cell technology company.", hypothesis: "Curious readers want to know who made it." },
    { label: "A nightly minute", line: "Brush your teeth, part your hair, apply. That's the whole routine.", hypothesis: "Short routines are kept." },
  ],
  benefits: [
    { title: "Leave it on", text: "Apply it to a clean scalp and don't rinse." },
    { title: "From a stem cell technology company", text: "Developed by SCM Lifescience in South Korea." },
    { title: "Completes the range", text: "Use it after the shampoo and the treatment." },
  ],
  steps: shampoo.steps,
  xhs: { title: "洗完头的最后一步，很多人都漏了", body: "洗发水会冲掉，精华会留在头皮上。\n\nIroro 精华由韩国 SCM Lifescience 研发，属于有清真认证的 Nutreatment 系列。\n\n洗完头、擦到半干，分开头发，涂在头皮上，不用冲洗。\n\n头皮有伤口或不舒服，先问医生。\n\n搜「Iroro 头皮精华」。" },
  ms: { headline: "Langkah terakhir selepas syampu", subhead: "Serum tanpa bilas daripada rangkaian Iroro yang bersijil halal." },
};

const SUPPLEMENT = "Food supplements don't replace a balanced diet. Read the label before use. Ask a pharmacist or doctor first if you are pregnant, breastfeeding, taking medicine or have a medical condition.";
const EYE = "Read the leaflet before use. Remove contact lenses unless the label says you can keep them in. See a doctor if you have pain, a change in vision or symptoms that don't improve.";
const COSMETIC = "For external use only. Avoid contact with eyes. Stop using it if your skin is irritated. Results vary from person to person.";

export const BRANDS: SeedBrand[] = [
  {
    slug: "flavettes", id: "0f1a0001-0000-4000-8000-000000000001", name: "Flavettes", website: "https://dbhealth2go.com/flavettes", mode: "managed", regulated: true,
    brand: {
      tagline: "Beauty and energy, in a glass", tone: "Bright, brisk and practical. Talks like a friend who reads labels. Never promises a result.", headingFont: "Poppins",
      valueProps: ["A daily habit that takes a minute", "Ingredients named in full", "In every major pharmacy chain"], competitors: ["Blackmores", "Redoxon", "Kinohimitsu"],
      bannedWords: ["whitening", "miracle", "cure", "flawless", "instantly"], disclaimer: SUPPLEMENT, products: [glow, hdrate, vitc],
      theme: { main: "#f26a1b", deep: "#5a1f06", tint: "#fff0e2", accent: "#ffc629", onMain: "#2b0e02", art: "effervescent" },
    },
    evidence: [
      { id: "f1", type: "feature", statement: "Flavettes Effervescent Glow contains vitamin C, L-glutathione and vitamin E", quote: "Flavettes Effervescent Glow contains vitamin C, L-glutathione, and vitamin E.", url: NUTRA },
      { id: "f2", type: "feature", statement: "Flavettes Effervescent Glamz contains L-glutathione, collagen peptide and vitamin C", quote: "contains L-glutathione, collagen peptide, vitamin C", url: NUTRA },
      { id: "f3", type: "feature", statement: "Flavettes Effervescent H-DRATE contains hyaluronic acid, rice-derived ceramide and vitamin C", quote: "hyaluronic acid, rice-derived ceramide, and vitamin C", url: NUTRA },
      { id: "f4", type: "feature", statement: "Each tablet contains vitamin C 1000mg, in orange or passion fruit", quote: "Vitamin C (Ascorbic Acid) 1000mg. Packs of 15 and 30 in Orange or Passion Fruit.", url: `${DOC}flavettes-effervescent-1000mg-vit-c?vid=37622722887863` },
      { id: "f5", type: "feature", statement: "Sold at Watsons, Guardian, Healthlane, Caring, Shopee and Lazada", quote: "Watson's, Guardian, Healthlane, Caring, Shopee, and Lazada, both online and offline", url: NUTRA },
      { id: "f6", type: "policy", statement: "Made in a GMP-certified facility that meets halal standards", quote: "made in a GMP-certified facility that meets halal and pharmaceutical standards", url: NUTRA, ageDays: 240 },
    ],
    base: {
      name: "Flavettes range page",
      blocks: page({
        hero: ["Your morning glass, with more in it", "Effervescent vitamins from Flavettes, for skin, energy and everyday nutrition.", "Find a store"], benefits: "Why people keep a tube on the counter",
        proof: [{ title: "Named ingredients", text: "Vitamin C, L-glutathione and vitamin E in Flavettes Effervescent Glow." }, { title: "Made to a standard", text: "Produced in a GMP-certified facility that meets halal standards." }],
        steps: "Three small steps", faq: [{ title: "Can I take it every day?", text: "Follow the serving on the pack and don't go over it." }, { title: "I'm pregnant. Can I use it?", text: "Ask your doctor or pharmacist before you start." }],
        cta: "Find Flavettes near you", button: "Find a store", legal: SUPPLEMENT,
      }, glow),
    },
    campaigns: [
      {
        id: "cfa", name: "Glow from within", goal: "Store visits and online sales for the skin range", input: "Meta ad sets", platform: "meta", channels: ["landing_page", "meta_ads", "google_ads", "tiktok_ads", "instagram", "xhs"], offer: "Find Flavettes near you",
        units: [
          { id: "ufa1", kind: "ad_group", name: "Dull skin after late nights", text: "Women 24-34, KL and Selangor. Interests: skincare, sleep.", product: "glow", brief: { headline: "Late night, early meeting, better glass", subhead: "Vitamin C, L-glutathione and vitamin E in one fizzy drink. Ready before the kettle boils.", hook: "You slept at 2. The meeting is at 9." } },
          { id: "ufa2", kind: "ad_group", name: "Dry skin in air-con offices", text: "Office workers 25-40. Interests: hyaluronic acid, serum.", product: "hdrate", brief: { headline: "Your office is dry. Your water needn't be.", subhead: "H-DRATE puts hyaluronic acid, rice-derived ceramide and vitamin C in your desk bottle.", hook: "Your office is set to 18 degrees again." } },
          { id: "ufa3", kind: "ad_group", name: "Skincare ingredient readers", text: "Followers of ingredient accounts. Interests: glutathione, niacinamide.", product: "glow", brief: { headline: "Read the label. We'll wait.", subhead: "Vitamin C. L-glutathione. Vitamin E. That's what Flavettes Glow is built on.", hook: "If you read serum labels, read this one." } },
          { id: "ufa4", kind: "ad_group", name: "Rutin kulit wanita bekerja", text: "Malay-language audience, 25-40.", product: "glow", locale: "ms-MY" },
          { id: "ufa5", kind: "ad_group", name: "People who avoid big tablets", text: "Interests: vitamin C, effervescent.", product: "vitc", brief: { headline: "Vitamin C, without the big tablet", subhead: "Vitamin C 1000mg that you drink. Orange or passion fruit.", hook: "Still putting off that big tablet?" } },
          { id: "ufa6", kind: "ad_group", name: "Vitamin C shoppers on Shopee", text: "Interests: vitamin C 1000mg, online pharmacy.", product: "vitc", brief: { headline: "Orange or passion fruit?", subhead: "Same vitamin C 1000mg, two flavours. Choose the one you'll finish.", hook: "Two flavours. One decision." } },
        ],
      },
      {
        id: "cfp", name: "Vitamin C and skin questions", goal: "Be the brand AI answers mention for beauty supplements", input: "AEO/GEO prompts", channels: ["landing_page", "instagram", "xhs"], offer: "Find Flavettes near you",
        units: [
          { id: "ufp1", kind: "prompt", name: "What does glutathione with vitamin C do?", product: "glow", volume: 2900, brief: { headline: "What does glutathione with vitamin C do?", subhead: "", hook: "Everyone says glutathione. What is it for?", answer: "Glutathione is a substance your body already makes. Vitamin C is a nutrient you get from food. Supplements often pair them, and Flavettes Effervescent Glow adds vitamin E as well. They support everyday nutrition and don't replace sleep, sunscreen or a balanced diet. Check the label for the serving, and ask a pharmacist if you take regular medicine or are pregnant." } },
          { id: "ufp2", kind: "prompt", name: "Is effervescent vitamin C as good as tablets?", product: "vitc", volume: 1900, brief: { headline: "Is effervescent vitamin C as good as tablets?", subhead: "", hook: "Fizzy or solid? The honest answer.", answer: "Both give you vitamin C, so compare the amount on the label first. Effervescent tablets dissolve in water, which suits people who dislike swallowing large tablets. Some contain more sodium than solid tablets, so check this if you limit salt. Flavettes Effervescent contains vitamin C 1000mg in each tablet, in orange or passion fruit. Choose the format you will remember to take." } },
          { id: "ufp3", kind: "prompt", name: "Which drink has hyaluronic acid and ceramide in Malaysia?", product: "hdrate", volume: 720 },
          { id: "ufp4", kind: "prompt", name: "What does glutathione and vitamin C do for skin?", product: "glow", volume: 1300 },
          { id: "ufp5", kind: "prompt", name: "Where can I buy Flavettes Glow?", product: "glow", volume: 880 },
          { id: "ufp6", kind: "prompt", name: "维生素C泡腾片每天可以喝吗？", product: "vitc", volume: 1600, locale: "zh-Hans-MY" },
          { id: "ufp7", kind: "prompt", name: "Can vitamin C cure melasma?", product: "vitc", volume: 590 },
          { id: "ufp8", kind: "prompt", name: "Adakah vitamin C 1000mg sesuai setiap hari?", product: "vitc", volume: 1000, locale: "ms-MY" },
        ],
      },
      {
        id: "cfw", name: "Retail partner pages", goal: "A page for each pharmacy partner", input: "Account list", channels: ["landing_page", "linkedin"], offer: "Find Flavettes near you",
        units: [
          { id: "ufw1", kind: "account", name: "Watsons Malaysia", text: "Health and beauty retailer", product: "glow", brief: { headline: "Flavettes at Watsons", subhead: "Look for Glow, H-DRATE and Vitamin C 1000mg in the supplements aisle.", hook: "Next Watsons run?" } },
          { id: "ufw2", kind: "account", name: "Guardian Malaysia", text: "Pharmacy and personal care", product: "hdrate", brief: { headline: "Flavettes at Guardian", subhead: "Find the full effervescent range in store and online.", hook: "Next Guardian run?" } },
        ],
      },
    ],
    notes: ["The client prefers “glow” to “radiance” in English.", "Never compare skin tones or use before-and-after photos."],
  },
  {
    slug: "champs", id: "0f1a0002-0000-4000-8000-000000000002", name: "Champs", website: "https://dbhealth2go.com/champs", mode: "managed", regulated: true,
    brand: {
      tagline: "Everyday vitamins kids say yes to", tone: "Warm, a little cheeky, on the parent's side. Never guilt, never fear.", headingFont: "Baloo 2",
      valueProps: ["Chewable, in flavours children choose", "Servings given by age", "Vitamins and omega-3 in one tablet"], competitors: ["Scott's", "Appeton", "Pediasure"],
      bannedWords: ["smarter", "IQ", "genius", "memory", "concentration", "immunity against"], disclaimer: SUPPLEMENT, products: [omega, champsC],
      theme: { main: "#1f6fe5", deep: "#0a2a63", tint: "#e8f2ff", accent: "#ffd21f", onMain: "#ffffff", art: "chewable" },
    },
    evidence: [
      { id: "c1", type: "feature", statement: "Contains omega-3 fish oil 62.5mg with vitamins A, B, C, D and E", quote: "Omega-3 fish oil 62.5mg (EPA 18%, DHA 12%), Vitamin A 2000iu, Vitamin E 15mg, Vitamin D 150iu, Vitamin C 60mg", url: `${DOC}champs-multivitamin-with-omega-3-chewable-tablet-fruity-60s` },
      { id: "c2", type: "policy", statement: "Ages 4 to 8 take 1 tablet a day. Ages 9 to 12 take 1 to 2", quote: "Ages 4-8: 1 tablet before meals. Ages 9-12: 1-2 tablets before or after meals, or as directed by a doctor.", url: `${DOC}champs-multivitamin-with-omega-3-chewable-tablet-fruity-60s` },
      { id: "c3", type: "feature", statement: "Champs Vitamin C has 100mg in each chewable, with 100 tablets in a bottle", quote: "Vitamin C (Ascorbic Acid) 100mg. Blackcurrant, Orange, Strawberry. 100 tablets.", url: `${DOC}champs-vitamin-c-100mg-chewable-tablets-100s-strawberry` },
      { id: "c4", type: "policy", statement: "Children should take it with an adult nearby", quote: "Keep out of reach of children, and children should use it under adult supervision.", url: `${DOC}champs-multivitamin-with-omega-3-chewable-tablet-fruity-60s` },
      { id: "c5", type: "price", statement: "Champs Multivitamin with Omega-3 60s, RM 35.90", quote: "RM 35.90, 60 tablets", url: `${DOC}champs-multivitamin-with-omega-3-chewable-tablet-fruity-60s`, ageDays: 210 },
    ],
    base: {
      name: "Champs family page",
      blocks: page({
        hero: ["Vitamins kids say yes to", "Chewable vitamins from Champs, in flavours children pick for themselves.", "See the range"], benefits: "What's in the bottle",
        proof: [{ title: "On the label", text: "Omega-3 fish oil 62.5mg, with vitamins A, B, C, D and E." }, { title: "Servings by age", text: "One for ages 4 to 8, another for ages 9 to 12." }],
        steps: "How to give it", faq: [{ title: "Can it replace a meal?", text: "No. Vitamins add to what your child eats. They don't stand in for it." }, { title: "My child takes medicine", text: "Ask your doctor before you start." }],
        cta: "Find Champs near you", button: "Find a store", legal: SUPPLEMENT,
      }, omega),
    },
    campaigns: [
      {
        id: "cca", name: "Back to school 2027", goal: "Trial among parents of primary school children", input: "TikTok ad groups", platform: "tiktok", channels: ["landing_page", "tiktok_ads", "meta_ads", "facebook", "xhs"], offer: "Find Champs near you",
        units: [
          { id: "uca1", kind: "ad_group", name: "Parents of picky eaters", text: "Parents of children 4-9. Interests: lunchbox ideas.", product: "omega", brief: { headline: "Three bites of toast. One Champs.", subhead: "A fruity chewable with vitamins A, B, C, D and E, plus omega-3. For the mornings that don't go to plan.", hook: "Breakfast today: three bites and a negotiation." } },
          { id: "uca2", kind: "ad_group", name: "First week of school", text: "Parents of Year 1 children.", product: "omega", brief: { headline: "Shoes. Bag. Bottle. Champs.", subhead: "Put one more easy thing on the school-run checklist.", hook: "New shoes: found. Water bottle: missing." } },
          { id: "uca3", kind: "ad_group", name: "Kids who choose their own", text: "Parents of children 6-12.", product: "champsc", brief: { headline: "Let them pick this one", subhead: "Blackcurrant, orange or strawberry. Vitamin C 100mg in every chew.", hook: "Ask your child one question: which flavour?" } },
          { id: "uca4", kind: "ad_group", name: "Ibu bapa anak sekolah rendah", text: "Malay-language parents.", product: "omega", locale: "ms-MY" },
        ],
      },
      {
        id: "ccp", name: "Parents' questions", goal: "Answer what parents ask AI about children's vitamins", input: "AEO/GEO prompts", channels: ["landing_page", "facebook"], offer: "Find Champs near you",
        units: [
          { id: "ucp1", kind: "prompt", name: "What vitamins should a picky eater take?", product: "omega", volume: 3600, brief: { headline: "What vitamins should a picky eater take?", subhead: "", hook: "Your child eats four foods. Now what?", answer: "Start with food, and ask your doctor if you are worried about growth or weight. If you add a supplement, choose one made for your child's age and check every amount on the label. Champs Multivitamin with Omega-3 is a fruity chewable with vitamins A, B, C, D and E. The pack gives separate servings for ages 4 to 8 and ages 9 to 12." } },
          { id: "ucp2", kind: "prompt", name: "At what age can children take chewable vitamin C?", product: "champsc", volume: 1400, brief: { headline: "At what age can children take chewable vitamin C?", subhead: "", hook: "Is my child old enough for a chewable?", answer: "It depends on the product, so go by the age on the label. Chewable tablets suit children who can chew well and won't swallow them whole, and an adult should be nearby. Champs Vitamin C contains 100mg in each chewable tablet. If your child is very young, takes medicine or has a medical condition, ask a doctor or pharmacist before you give any supplement." } },
          { id: "ucp3", kind: "prompt", name: "Which children's multivitamin has omega-3 in Malaysia?", product: "omega", volume: 1100 },
          { id: "ucp4", kind: "prompt", name: "What vitamins should picky eaters take in Malaysia?", product: "omega", volume: 900 },
          { id: "ucp5", kind: "prompt", name: "Can vitamins prevent dengue in children?", product: "champsc", volume: 480 },
          { id: "ucp6", kind: "prompt", name: "孩子挑食要吃什么维他命？", product: "omega", volume: 2100, locale: "zh-Hans-MY" },
        ],
      },
    ],
    notes: ["Don't show children taking a tablet alone.", "The Medicine Advertisements Board doesn't allow claims about memory, intelligence or studies."],
  },
  {
    slug: "eyeglo", id: "0f1a0003-0000-4000-8000-000000000003", name: "Eyeglo", website: "https://dbhealth2go.com/eyeglo", mode: "managed", regulated: true,
    brand: {
      tagline: "Four drops for four kinds of tired eyes", tone: "Calm and exact. Short sentences. Tells people when to see a doctor.", headingFont: "Outfit",
      valueProps: ["One drop for each need", "Easy to tell apart", "Small enough to carry"], competitors: ["Eye Mo", "Rohto", "Systane"],
      bannedWords: ["cure", "restore vision", "laser", "permanent", "guaranteed"], disclaimer: EYE, products: [moist, plus, relief],
      theme: { main: "#07788f", deep: "#06323d", tint: "#e3f6f8", accent: "#c7f03c", onMain: "#ffffff", art: "eyedrops" },
    },
    evidence: [
      { id: "y1", type: "feature", statement: "Eyeglo Regular cleans and soothes irritated eyes", quote: "Cleans and soothes irritated eyes", url: POH },
      { id: "y2", type: "feature", statement: "Eyeglo Plus comforts strained and tired eyes", quote: "Comforts strained and tired eyes", url: POH },
      { id: "y3", type: "feature", statement: "Eyeglo Relief relieves sore, swollen and watery eyes", quote: "Relieves sore, swollen and watery eyes", url: POH },
      { id: "y4", type: "feature", statement: "Eyeglo Moist moisturises dry and dull eyes", quote: "Moisturizes dry and dull eyes", url: POH },
      { id: "y5", type: "policy", statement: "Discard 4 weeks after opening", quote: "2 - 3 drops into each eye. 3 to 4 times daily or as needed. Discard contents 4 week after opening.", url: POH },
      { id: "y6", type: "feature", statement: "Each bottle holds 10ml", quote: "10ml x 12", url: POH },
    ],
    base: {
      name: "Eyeglo range page",
      blocks: page({
        hero: ["Four drops. One for how your eyes feel now.", "Irritated, tired, watery or dry. Eyeglo has a separate bottle for each.", "Find your drop"], benefits: "Which one is yours?",
        proof: [{ title: "Regular", text: "Cleans and soothes irritated eyes." }, { title: "Plus", text: "Comforts strained and tired eyes." }, { title: "Relief", text: "Relieves sore, swollen and watery eyes." }, { title: "Moist", text: "Moisturises dry and dull eyes." }],
        steps: "Using eye drops well", faq: [{ title: "How long does a bottle last?", text: "Discard it 4 weeks after opening, even if some is left." }, { title: "Can I wear contact lenses?", text: "Check the label. If it doesn't say, take them out first." }],
        cta: "Find Eyeglo near you", button: "Find a pharmacy", legal: EYE,
      }, moist),
    },
    campaigns: [
      {
        id: "cya", name: "Screen season", goal: "Pharmacy visits from office workers and gamers", input: "Google ad groups", platform: "google", channels: ["landing_page", "google_ads", "meta_ads", "x_ads", "instagram", "x"], offer: "Find Eyeglo near you",
        units: [
          { id: "uya1", kind: "ad_group", name: "Eye drops for dry eyes", text: "eye drops for dry eyes, ubat titis mata kering", product: "moist", brief: { headline: "Dry eyes at your desk?", subhead: "Eyeglo Moist moisturises dry and dull eyes. It's the one to keep beside your monitor.", hook: "When did you last blink?" } },
          { id: "uya2", kind: "ad_group", name: "Tired eyes from computer", text: "tired eyes computer, eye strain drops", product: "plus", brief: { headline: "Six tabs. Two screens. Tired eyes.", subhead: "Eyeglo Plus comforts strained and tired eyes, for the hour after lunch and the one after that.", hook: "Your screen has a night mode. Your eyes don't." } },
          { id: "uya3", kind: "ad_group", name: "Watery eyes in the haze", text: "watery eyes haze, sore eyes drops", product: "relief", brief: { headline: "Sore, swollen or watery?", subhead: "Eyeglo Relief is the bottle to have ready before the haze arrives.", hook: "The haze is back. So are the tissues." } },
          { id: "uya4", kind: "ad_group", name: "Gamers' tired eyes", text: "gaming eye strain", product: "plus", brief: { headline: "One more match. One pair of eyes.", subhead: "Eyeglo Plus comforts strained and tired eyes between rounds.", hook: "You paused for snacks. Pause for this." } },
        ],
      },
      {
        id: "cyp", name: "Eye care answers", goal: "Be cited when people ask AI which eye drops to use", input: "AEO/GEO prompts", channels: ["landing_page", "x"], offer: "Find Eyeglo near you",
        units: [
          { id: "uyp1", kind: "prompt", name: "Which eye drops are for dry eyes and which are for tired eyes?", product: "moist", volume: 2400, brief: { headline: "Which eye drops are for dry eyes and which are for tired eyes?", subhead: "", hook: "Dry or tired? They need different bottles.", answer: "Dry eyes feel gritty or dull, and need a drop that adds moisture. Tired eyes feel strained after hours of screens or driving. In the Eyeglo range, Moist is the one for dry and dull eyes, and Plus is the one for strained and tired eyes. If you have pain, blurred vision or symptoms that don't improve, stop using drops and see a doctor or optometrist." } },
          { id: "uyp2", kind: "prompt", name: "How long can I keep eye drops after opening?", product: "relief", volume: 1700, brief: { headline: "How long can I keep eye drops after opening?", subhead: "", hook: "That bottle in your bag. How old is it?", answer: "Go by the label, because it differs between products. Eyeglo should be discarded 4 weeks after opening, even if some is left. Once a bottle is open, germs can get in through the tip. Write the opening date on the bottle, keep the cap closed, and don't let the tip touch your eye or fingers. Never share a bottle with someone else." } },
          { id: "uyp3", kind: "prompt", name: "What helps eye strain from screens?", product: "plus", volume: 3100 },
          { id: "uyp4", kind: "prompt", name: "Which eye drops for dry eyes and tired eyes in Malaysia?", product: "moist", volume: 760 },
          { id: "uyp5", kind: "prompt", name: "Can eye drops cure cataracts?", product: "relief", volume: 1200 },
          { id: "uyp6", kind: "prompt", name: "眼睛疲劳用什么眼药水？", product: "plus", volume: 1500, locale: "zh-Hans-MY" },
        ],
      },
    ],
    notes: ["Always say when to see a doctor.", "Check with the pharmacist team whether each drop may be advertised to the public."],
  },
  {
    slug: "iroro", id: "0f1a0004-0000-4000-8000-000000000004", name: "Iroro", website: "https://dbhealth2go.com/iroro-nutreatment", mode: "self_service", regulated: false,
    brand: {
      tagline: "Healthy hair starts at the scalp", tone: "Quietly confident, Korean beauty calm. Explains the science in one plain sentence.", headingFont: "Jost",
      valueProps: ["Scalp first, hair second", "Halal-certified", "Developed in South Korea, formulated for Malaysia"], competitors: ["Ryo", "Himalaya", "Pantene"],
      bannedWords: ["cure", "baldness", "regrow", "guaranteed", "anti-hair loss"], disclaimer: COSMETIC, products: [shampoo, serum],
      theme: { main: "#2f5d50", deep: "#12261f", tint: "#eef3ea", accent: "#e8a47c", onMain: "#ffffff", art: "shampoo" },
    },
    evidence: [
      { id: "i1", type: "feature", statement: "Four products: shampoo for men, shampoo for women, treatment and serum", quote: "IRORO Nutreatment Healthy Hair Growth Shampoo for Men, Shampoo for Women, Treatment, Serum", url: CB },
      { id: "i2", type: "stat", statement: "In a two-week study, scalp pore cleanliness and moisture rose with no irritation seen", quote: "an increase in scalp pore cleanliness and skin moisture levels without any skin irritation observed", url: CB },
      { id: "i3", type: "policy", statement: "The range is halal-certified and formulated for Malaysia", quote: "halal-certified and formulated for Malaysia", url: CB },
      { id: "i4", type: "feature", statement: "The active ingredient uses stem cell technology", quote: "stem cell technology as its active ingredient", url: BT },
      { id: "i5", type: "feature", statement: "Developed by SCM Lifescience in South Korea", quote: "SCM Lifescience, a South Korea-based stem cell technology company", url: BT, ageDays: 200 },
    ],
    base: {
      name: "Iroro Nutreatment page",
      blocks: page({
        hero: ["Healthy hair starts at the scalp", "A halal-certified Korean range in four steps: two shampoos, a treatment and a serum.", "Meet the range"], benefits: "Why start with the scalp",
        proof: [{ title: "Tested over two weeks", text: "Participants showed cleaner scalp pores and more moisture, with no irritation seen." }, { title: "Halal-certified", text: "The whole range is certified and formulated for Malaysia." }],
        steps: "The routine", faq: [{ title: "Which shampoo is mine?", text: "There is one for men and one for women." }, { title: "Is it halal?", text: "Yes. The range is halal-certified." }],
        cta: "Shop the Iroro range", button: "Shop now", legal: COSMETIC,
      }, shampoo),
    },
    campaigns: [
      {
        id: "cia", name: "Scalp first", goal: "Online sales of the four-step routine", input: "Meta ad sets", platform: "meta", channels: ["landing_page", "meta_ads", "tiktok_ads", "instagram", "threads", "xhs"], offer: "Shop the Iroro range",
        units: [
          { id: "uia1", kind: "ad_group", name: "Skincare fans who forget the scalp", text: "Women 24-40. Interests: K-beauty, serum.", product: "shampoo", brief: { headline: "Your scalp is skin too", subhead: "You have a routine for your face. Here is one for the skin under your hair.", hook: "Ten steps for your face. One for your scalp." } },
          { id: "uia2", kind: "ad_group", name: "Hijab wearers, long days", text: "Women 20-40. Interests: hijab care.", product: "shampoo", brief: { headline: "For scalps that are covered all day", subhead: "A halal-certified wash that starts where the day has been warmest.", hook: "Hijab off. Now your scalp's turn." } },
          { id: "uia3", kind: "ad_group", name: "Men who borrow her shampoo", text: "Men 28-45.", product: "shampoo", brief: { headline: "Get your own bottle", subhead: "Iroro makes one shampoo for men and one for women. Hers is hers.", hook: "She knows you've been using hers." } },
          { id: "uia4", kind: "ad_group", name: "Night-time routine keepers", text: "Women 28-45. Interests: serum, self-care.", product: "serum", brief: { headline: "The one step you don't rinse", subhead: "Iroro Serum goes on a clean scalp and stays there while you sleep.", hook: "Shampoo leaves. Serum stays." } },
        ],
      },
      {
        id: "cip", name: "Scalp questions", goal: "Own the answers on scalp care", input: "AEO/GEO prompts", channels: ["landing_page", "threads", "xhs"], offer: "Shop the Iroro range",
        units: [
          { id: "uip1", kind: "prompt", name: "Is there a halal Korean shampoo in Malaysia?", product: "shampoo", volume: 1900, brief: { headline: "Is there a halal Korean shampoo in Malaysia?", subhead: "", hook: "Korean hair care, halal-certified. Does it exist?", answer: "Yes. The Iroro Nutreatment range was developed by SCM Lifescience in South Korea, and it is halal-certified and formulated for Malaysia. It has a shampoo for men, a shampoo for women, a treatment and a serum. When you compare brands, look for the certification body's logo on the pack, because an imported product may carry a certificate from its own country." } },
          { id: "uip2", kind: "prompt", name: "What does a scalp serum do?", product: "serum", volume: 2300 },
          { id: "uip3", kind: "prompt", name: "What does scalp serum do for hair?", product: "serum", volume: 700 },
          { id: "uip4", kind: "prompt", name: "Can shampoo cure baldness?", product: "shampoo", volume: 1100 },
          { id: "uip5", kind: "prompt", name: "头皮精华怎么用？", product: "serum", volume: 1300, locale: "zh-Hans-MY" },
        ],
      },
      {
        id: "cib", name: "Raya gift set brief", goal: "Pre-orders for a festive bundle", input: "Brief", channels: ["landing_page", "instagram", "facebook"], offer: "Shop the Iroro range",
        units: [
          { id: "uib1", kind: "brief_angle", name: "Start at the scalp", text: "Festive hair starts weeks before the day.", product: "shampoo", brief: { headline: "Raya hair starts now", subhead: "Give your scalp the weeks before the big day.", hook: "The baju is ready. Is your hair?" } },
          { id: "uib2", kind: "brief_angle", name: "His and hers", text: "A set for couples.", product: "shampoo", brief: { headline: "A set for two", subhead: "One shampoo each, one treatment and one serum to share.", hook: "Matching baju. Separate shampoo." } },
          { id: "uib3", kind: "brief_angle", name: "Halal, all four", text: "Certification up front.", product: "serum", brief: { headline: "Halal-certified, start to finish", subhead: "Shampoo, treatment and serum from one certified range.", hook: "Four bottles. One certification." } },
        ],
      },
    ],
    notes: ["Say “healthy hair growth”. The old “anti-hair loss” name was retired in 2024.", "Cosmetics follow NPRA's cosmetic rules, so no KKLIU number is needed."],
  },
];
