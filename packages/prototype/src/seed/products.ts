import type { SalesChannel } from "../channels.ts";
import type { Command } from "../commands.ts";
import { EMPTY_ITEM, issuesOf, listingId, type ItemFields } from "../products.ts";
import type { State } from "../types.ts";
import type { SeedBrand } from "./brands.ts";

type Row = Partial<ItemFields> & Pick<ItemFields, "sku" | "name">;
const FIZZ = "Drop one tablet in a glass of water, let it dissolve, then drink. Follow the serving on the pack.";
const CHEW = "Chew one serving. The pack gives the amount for each age.";
const DROPS = "Follow the number of drops on the leaflet. Discard the bottle 4 weeks after opening.";
const c1000 = (option: string, n: number, code: string): Row => ({ sku: code, name: "Flavettes Vitamin C 1000mg", option, size: `${n} tablets`, group: "flavettes-c1000", category: "Vitamins and supplements", description: `Effervescent vitamin C 1000mg in ${option.toLowerCase()} flavour. For people who would rather drink their vitamin C than swallow a large tablet.`, highlights: ["Vitamin C 1000mg in each tablet", "Orange or passion fruit"], howTo: FIZZ, price: n === 30 ? 5490 : 3190, stock: n === 30 ? 184 : 62 });
const champsC = (option: string, code: string, stock: number): Row => ({ sku: code, name: "Champs Vitamin C 100mg", option, size: "100 tablets", group: "champs-c100", category: "Children's vitamins", description: `Chewable vitamin C 100mg for children, in ${option.toLowerCase()} flavour.`, highlights: ["Vitamin C 100mg in each chewable tablet", "Three flavours: blackcurrant, orange and strawberry"], howTo: CHEW, price: 2890, stock });
const eyeglo = (name: string, use: string, code: string, stock: number): Row => ({ sku: code, name: `Eyeglo ${name}`, size: "10ml", group: "eyeglo-drops", option: name, category: "Eye drops", description: `${use}. One of four Eyeglo eye drops, each made for a different need.`, highlights: [use, "10ml bottle that fits a desk drawer or handbag"], howTo: DROPS, price: 1590, stock });

/** Names, ingredients and pack sizes come from the public pages in brands.ts. Prices, stock and codes are made up. */
const PRODUCTS: Record<string, Row[]> = {
  flavettes: [
    { sku: "FLV-GLOW", name: "Flavettes Effervescent Glow", category: "Beauty supplements", description: "A fizzy daily drink with vitamin C, L-glutathione and vitamin E.", highlights: ["Vitamin C, L-glutathione and vitamin E in one tablet", "Dissolves in water, so there is nothing to swallow whole"], howTo: FIZZ, price: 6990, salePrice: 5990, stock: 240 },
    { sku: "FLV-HDRATE", name: "Flavettes Effervescent H-DRATE", category: "Beauty supplements", description: "A fizzy drink with hyaluronic acid, rice-derived ceramide and vitamin C.", highlights: ["Hyaluronic acid and rice-derived ceramide", "With vitamin C"], howTo: FIZZ, price: 6990, stock: 118 },
    { sku: "FLV-GLAMZ", name: "Flavettes Effervescent Glamz", category: "Beauty supplements", description: "A fizzy drink with L-glutathione, collagen peptide and vitamin C.", highlights: ["L-glutathione and collagen peptide"], price: 7490, stock: 0 },
    c1000("Orange", 15, "FLV-C1000-OR15"), c1000("Orange", 30, "FLV-C1000-OR30"), c1000("Passion fruit", 15, "FLV-C1000-PF15"), c1000("Passion fruit", 30, "FLV-C1000-PF30"),
  ],
  champs: [
    { sku: "CHP-OMEGA-60", name: "Champs Multivitamin with Omega-3", category: "Children's vitamins", size: "60 tablets", description: "A fruity chewable with vitamins A, B, C, D and E, plus omega-3 fish oil 62.5mg.", highlights: ["Omega-3 fish oil 62.5mg", "Vitamins A, B, C, D and E", "Servings given by age on the pack"], howTo: CHEW, price: 3590, stock: 310 },
    champsC("Blackcurrant", "CHP-C100-BC", 96), champsC("Orange", "CHP-C100-OR", 143), champsC("Strawberry", "CHP-C100-ST", 8),
  ],
  eyeglo: [eyeglo("Regular", "Cleans and soothes irritated eyes", "EYG-REG-10", 520), eyeglo("Plus", "Comforts strained and tired eyes", "EYG-PLUS-10", 388), eyeglo("Relief", "Relieves sore, swollen and watery eyes", "EYG-REL-10", 0), eyeglo("Moist", "Moisturises dry and dull eyes", "EYG-MOI-10", 274)],
  iroro: [
    { sku: "IRO-SH-M", name: "Iroro Nutreatment Shampoo", option: "Men", group: "iroro-shampoo", category: "Shampoo", description: "A halal-certified shampoo from the Healthy Hair Growth range, with a formula for men.", highlights: ["Halal-certified and formulated for Malaysia", "Developed by SCM Lifescience in South Korea"], howTo: "Massage into the scalp, then rinse.", price: 8900, stock: 75 },
    { sku: "IRO-SH-W", name: "Iroro Nutreatment Shampoo", option: "Women", group: "iroro-shampoo", category: "Shampoo", description: "A halal-certified shampoo from the Healthy Hair Growth range, with a formula for women.", highlights: ["Halal-certified and formulated for Malaysia", "Developed by SCM Lifescience in South Korea"], howTo: "Massage into the scalp, then rinse.", price: 8900, stock: 81 },
    { sku: "IRO-TREAT", name: "Iroro Nutreatment Treatment", category: "Hair treatment", description: "A halal-certified treatment to use after the shampoo, through the lengths of the hair.", highlights: ["Use it after the shampoo", "Halal-certified and formulated for Malaysia"], howTo: "Smooth through the lengths after shampooing, then rinse.", price: 9900, stock: 44 },
    { sku: "IRO-SERUM", name: "Iroro Nutreatment Serum", category: "Scalp serum", description: "A leave-on scalp serum that completes the Iroro routine.", highlights: ["Leave it on, no rinsing", "Developed by SCM Lifescience in South Korea"], howTo: "Apply to a clean scalp and leave it on.", price: 15900, stock: 0 },
  ],
};
/** Stores that are already connected in the sample, and what each one was last sent. */
const SHOPS: Record<string, SalesChannel[]> = { flavettes: ["shopify", "shopee", "lazada", "google_merchant"], champs: ["shopee", "tiktok_shop", "meta_catalog"], eyeglo: ["shopee", "google_merchant"], iroro: ["shopify", "tiktok_shop", "meta_catalog"] };

export function seedProducts(seed: SeedBrand, now: () => State, act: (cmd: Command, at: Date) => unknown, days: (d: number) => Date) {
  const rows = PRODUCTS[seed.slug] ?? [];
  const shops = SHOPS[seed.slug] ?? [];
  if (!rows.length) return;
  rows.forEach((r, i) => {
    const page = r.sku.toLowerCase();
    // The last supplement has no registration number yet, so its listings show what is missing.
    const registration = seed.regulated && !(rows.length > 3 && i === 2) ? `MAL0000000${i + 1}${seed.slug === "eyeglo" ? "X" : "N"}` : "";
    act({ type: "product.save", item: { ...EMPTY_ITEM, brand: seed.name, link: `https://shop.${seed.slug}.example/${page}`, images: r.sku === "FLV-GLAMZ" ? [] : [`https://shop.${seed.slug}.example/pictures/${page}.jpg`], registration, ...r } }, days(-9 + i * 0.1));
  });
  const ids = Object.keys(now().item);
  for (const channel of shops) act({ type: "shop.connect", channel, connected: true }, days(-8));
  act({ type: "listing.make", ids, channels: shops }, days(-7));
  const listings = (part: string[], channels: SalesChannel[]) => part.flatMap((id) => channels.map((c) => now().listing[listingId(id, c)]!)).filter((l) => l && !issuesOf(now(), l).some((x) => x.severity === "block"));
  const approve = (ls: ReturnType<typeof listings>, at: Date, number = true) => {
    act({ type: "listing.approve", items: ls.map((l) => ({ id: l.id, contentHash: l.contentHash })) }, at);
    if (seed.regulated && number) for (const l of ls) act({ type: "listing.regulatory", id: l.id, value: `KKLIU 0000/${at.getFullYear()}` }, at);
  };
  // Products at every stage: sent, approved and waiting for a number, changed since they went out, and still to review.
  const [first, second, , fourth] = ids;
  approve(listings([first!, second!], shops), days(-5));
  for (const channel of shops) act({ type: "shop.send", channel }, days(-4));
  if (fourth) approve(listings([fourth], shops.slice(0, 2)), days(-1), false);
  const changed = now().listing[listingId(second!, shops[0]!)]!;
  act({ type: "listing.edit", id: changed.id, title: `${changed.title}, new pack`, description: changed.description }, days(-0.5));
}
