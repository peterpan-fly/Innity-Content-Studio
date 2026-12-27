import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { LandingPage } from "@ics/studio-ui/landing";
import { server } from "../../../../server/index.ts";

type Props = { params: Promise<{ workspace: string; page: string }> };
const load = cache((workspace: string, page: string) => server().core.publicPage(workspace, page));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { workspace, page } = await params;
  const p = await load(workspace, page);
  if (!p) return {};
  const index = p.indexing === "index";
  return {
    title: `${p.title} | ${p.brandName}`,
    description: p.blocks.find((b) => b.type === "hero")?.data.subhead?.slice(0, 160),
    robots: { index, follow: index },
    alternates: { canonical: `${process.env.BETTER_AUTH_URL}/p/${workspace}/${page}` },
  };
}
export default async function Page({ params }: Props) {
  const { workspace, page } = await params;
  const p = await load(workspace, page);
  if (!p) notFound();
  const updated = new Date(p.publishedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kuala_Lumpur" });
  return <main><LandingPage brandName={p.brandName} theme={p.theme} blocks={p.blocks} answer={p.purpose === "answer"} updated={updated} pictureUrl={(id) => `/p/${encodeURIComponent(workspace)}/${encodeURIComponent(page)}/pictures/${encodeURIComponent(id)}`} /></main>;
}
