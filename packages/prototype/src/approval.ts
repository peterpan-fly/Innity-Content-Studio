import { AppError, DEFAULT_POLICY, fitsFormat, formatExample, type ContentKind, type Policy, type ProductKind } from "@ics/schemas";
import { isAd } from "./checks.ts";
import { productOf } from "./compose.ts";
import type { Records, State } from "./types.ts";

type V = Records["variant"];
export const policyOf = (state: State): Policy => state.policy.policy ?? DEFAULT_POLICY;
/** A client turns the rule on, and then it covers the kinds of product that Innity's settings name. A product nobody has sorted yet counts as covered. */
export const isRegulated = (state: State, product: ProductKind | undefined) => state.brand.brand!.adApproval.required && (!product || policyOf(state).approval.products.includes(product));
export const approvalApplies = (state: State, content: ContentKind, product: ProductKind | undefined) => isRegulated(state, product) && policyOf(state).approval.content.includes(content);
export const contentKindOf = (channel: V["channel"]): ContentKind => (channel === "landing_page" ? "pages" : isAd(channel) ? "ads" : "posts");
/** True while this exact version still waits for its number. */
export function needsNumber(state: State, v: V): boolean {
  if (v.regulatoryRef?.contentHash === v.contentHash) return false;
  const unit = state.unit[v.signalUnitId];
  return approvalApplies(state, contentKindOf(v.channel), unit && productOf(state, unit).kind);
}
export function checkNumber(state: State, value: string) {
  const { format } = policyOf(state).approval;
  if (!fitsFormat(format, value)) throw new AppError("invalid", `Use the format ${formatExample(format)}.`);
}
