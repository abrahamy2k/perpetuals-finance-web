import type { Metadata } from "next";
import { LeverageLab } from "@/components/lab/LeverageLab";

export const metadata: Metadata = {
  title: "Leverage sheet",
  description: "The leverage sheet of the Perpetuals Finance app, on its own. Demo data, simulated funds.",
};

export default async function LeverageLabPage({ searchParams }: { readonly searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  return <LeverageLab key={String(params.market)} symbol={params.market === "BTC" ? "BTC-USD" : "SOL-USD"} />;
}
