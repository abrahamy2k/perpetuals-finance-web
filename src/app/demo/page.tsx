import type { Metadata } from "next";
import { DemoApp } from "@/components/demo/DemoApp";

export const metadata: Metadata = {
  title: "Live demo",
  description: "The Perpetuals Finance app recreated in the browser. Demo data, simulated funds.",
};

export default async function DemoPage({ searchParams }: { readonly searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const glass = params.glass === "solid" ? "solid" : "auto";
  return <DemoApp glass={glass} />;
}
