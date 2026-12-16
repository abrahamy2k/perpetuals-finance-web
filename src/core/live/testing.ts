import type { Scheduler } from "./marketData";
import type { LiveTransport, SocketConnection, SocketHandlers } from "./liveMarketData";

/** A manual clock for tests: tasks run only when time is advanced. */
export class ManualScheduler implements Scheduler {
  private time: number;
  private next = 0;
  private readonly tasks = new Map<number, { at: number; task: () => void }>();

  constructor(start: number) {
    this.time = start;
  }

  now(): number {
    return this.time;
  }

  setTimeout(task: () => void, delayMs: number): unknown {
    const handle = ++this.next;
    this.tasks.set(handle, { at: this.time + delayMs, task });
    return handle;
  }

  clearTimeout(handle: unknown): void {
    if (typeof handle === "number") this.tasks.delete(handle);
  }

  /** Moves the clock forward, running every task that falls due, in time order. */
  advance(ms: number): void {
    const end = this.time + ms;
    for (;;) {
      const due = [...this.tasks.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
      if (due === undefined) break;
      this.tasks.delete(due[0]);
      this.time = Math.max(this.time, due[1].at);
      due[1].task();
    }
    this.time = end;
  }
}

/** A scripted transport: info answers come from a queue, sockets are driven by the test. */
export class FakeTransport implements LiveTransport {
  readonly infoRequests: unknown[] = [];
  readonly answers: Array<unknown | Error> = [];
  readonly sockets: Array<{ handlers: SocketHandlers; sent: string[]; closed: boolean }> = [];

  readonly signals: Array<AbortSignal | undefined> = [];

  postInfo(body: unknown, signal?: AbortSignal): Promise<unknown> {
    this.infoRequests.push(body);
    this.signals.push(signal);
    const answer = this.answers.shift();
    if (answer === undefined) return Promise.reject(new Error("No scripted answer"));
    if (answer instanceof Error) return Promise.reject(answer);
    if (signal === undefined) return Promise.resolve(answer);
    return new Promise((resolve, reject) => {
      if (signal.aborted) reject(new Error("aborted"));
      signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
      Promise.resolve(answer).then(resolve, reject);
    });
  }

  openSocket(_url: string, handlers: SocketHandlers): SocketConnection {
    const socket = { handlers, sent: [] as string[], closed: false };
    this.sockets.push(socket);
    return {
      send: (text) => socket.sent.push(text),
      close: () => {
        socket.closed = true;
      },
    };
  }

  get socket() {
    const last = this.sockets.at(-1);
    if (last === undefined) throw new Error("No socket opened");
    return last;
  }
}

/** Lets pending promise callbacks run. */
export const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));
