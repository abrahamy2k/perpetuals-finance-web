import type { Metadata } from "next";
import { DemoApp } from "@/components/demo/DemoApp";
import { isSendOutcome } from "@/core/send";

export const metadata: Metadata = {
  title: "Live demo",
  description: "The Perpetuals Finance app recreated in the browser. Demo data, simulated funds.",
};

export default async function DemoPage({ searchParams }: { readonly searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const glass = params.glass === "solid" ? "solid" : "auto";
  // Review only: ?send=notSent, rejected or unknown makes the first send end that way, to check those states.
  const send = typeof params.send === "string" && isSendOutcome(params.send) ? params.send : "sent";
  return <DemoApp glass={glass} sendOutcome={send} />;
}
