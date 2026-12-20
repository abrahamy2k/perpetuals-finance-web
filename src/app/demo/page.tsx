import type { Metadata } from "next";
import { DemoApp } from "@/components/demo/DemoApp";
import { isAddFundsOutcome } from "@/core/addFunds";
import { isSendOutcome } from "@/core/send";

export const metadata: Metadata = {
  title: "Live demo",
  description: "The Perpetuals Finance app recreated in the browser. Demo data, simulated funds.",
};

export default async function DemoPage({ searchParams }: { readonly searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const glass = params.glass === "solid" ? "solid" : "auto";
  // Review only: ?send=notSent, rejected or unknown, and ?add=failed, make the first try end that way, to check those states.
  const send = typeof params.send === "string" && isSendOutcome(params.send) ? params.send : "sent";
  const add = typeof params.add === "string" && isAddFundsOutcome(params.add) ? params.add : "added";
  return <DemoApp glass={glass} sendOutcome={send} addFundsOutcome={add} />;
}
