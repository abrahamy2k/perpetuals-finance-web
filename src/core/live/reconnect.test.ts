import { describe, expect, it } from "vitest";
import { CONNECT_TIMEOUT_MS, LiveMarketData } from "./index";
import saved from "./saved/snapshot-2026-12-22.json";
import { FakeTransport, ManualScheduler, settle } from "./testing";

const T0 = Date.UTC(2026, 11, 22, 14, 30);
const frame = (coin: string, markPx: string) =>
  JSON.stringify({ channel: "activeAssetCtx", data: { coin, ctx: { markPx, prevDayPx: "1", funding: "0.0000125", openInterest: "10", dayNtlVlm: "5" } } });

describe("a reconnection that gets no answer", () => {
  it("is given up after 15 s and tried again", async () => {
    const scheduler = new ManualScheduler(T0);
    const transport = new FakeTransport();
    transport.answers.push(saved.answer);
    const data = new LiveMarketData(transport, scheduler);
    data.start();
    await settle();
    transport.socket.handlers.onOpen();
    transport.socket.handlers.onMessage(frame("SOL", "57.4"));
    scheduler.advance(40_000);
    transport.answers.push(new Promise(() => undefined), saved.answer);
    transport.socket.handlers.onClose();
    scheduler.advance(1_000);
    expect(transport.infoRequests).toHaveLength(2);
    scheduler.advance(CONNECT_TIMEOUT_MS);
    expect(transport.signals[1]?.aborted).toBe(true);
    scheduler.advance(2_000);
    await settle();
    expect(transport.infoRequests).toHaveLength(3);
    expect(transport.sockets).toHaveLength(2);
    transport.socket.handlers.onOpen();
    transport.socket.handlers.onMessage(frame("SOL", "57.5"));
    expect(data.state("SOL-USD")).toBe("live");
    // Once it delivers, the time limit no longer applies.
    scheduler.advance(CONNECT_TIMEOUT_MS + 5_000);
    expect(transport.sockets).toHaveLength(2);
    expect(transport.infoRequests).toHaveLength(3);
    data.stop();
  });

  it("gives up a minute's refresh that gets no answer, and goes on refreshing", async () => {
    const scheduler = new ManualScheduler(T0);
    const transport = new FakeTransport();
    transport.answers.push(saved.answer, new Promise(() => undefined), saved.answer);
    const data = new LiveMarketData(transport, scheduler);
    const errors: string[] = [];
    data.subscribe((event) => (event.type === "error" ? errors.push(event.message) : undefined));
    data.start();
    await settle();
    transport.socket.handlers.onOpen();
    // The socket goes on delivering all the while: only the refresh is silent.
    const minute = async () => {
      for (let s = 0; s < 60; s += 5) {
        scheduler.advance(5_000);
        transport.socket.handlers.onMessage(frame("SOL", "57.4"));
        await settle();
      }
    };
    await minute();
    expect(transport.infoRequests).toHaveLength(2);
    expect(transport.signals[1]?.aborted).toBe(false);
    await minute();
    expect(transport.signals[1]?.aborted).toBe(true);
    expect(errors).toHaveLength(1);
    await minute();
    expect(transport.infoRequests).toHaveLength(3);
    expect(transport.sockets).toHaveLength(1);
    expect(data.state("SOL-USD")).toBe("live");
    data.stop();
  });
});
