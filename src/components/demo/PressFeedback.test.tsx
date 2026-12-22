// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PressFeedback } from "./PressFeedback";
import { pressScale } from "./motion";

interface Played {
  readonly frames: Keyframe[];
  readonly timing: KeyframeAnimationOptions;
  playState: string;
  onfinish: (() => void) | null;
  readonly cancel: ReturnType<typeof vi.fn>;
}
let played: Played[] = [];
let reduce = false;

beforeEach(() => {
  played = [];
  reduce = false;
  window.matchMedia = (query: string) => ({ matches: reduce && query.includes("reduced-motion"), media: query, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList;
  Object.assign(Element.prototype, {
    animate: (frames: Keyframe[], timing: KeyframeAnimationOptions) => {
      const motion: Played = { frames, timing, playState: "running", onfinish: null, cancel: vi.fn() };
      played.push(motion);
      return motion;
    },
  });
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(300);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(50);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ left: 0, right: 300, top: 0, bottom: 50, width: 300, height: 50, x: 0, y: 0, toJSON: () => ({}) });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Reflect.deleteProperty(Element.prototype, "animate");
});

const at = (x: number, y: number, pointerId = 1) => ({ pointerId, button: 0, clientX: x, clientY: y });
function setup() {
  const onClick = vi.fn();
  const view = render(
    <>
      <PressFeedback />
      <button type="button" onClick={onClick}>
        <span>Open</span>
      </button>
      <button type="button" disabled>
        Off
      </button>
      <button type="button" aria-disabled="true">
        Paused
      </button>
      <p>Text</p>
    </>,
  );
  return { onClick, view };
}
/** The way in has run its 100 ms. */
const arrive = () => {
  const motion = played[0];
  if (!motion) throw new Error("no press");
  motion.playState = "finished";
  motion.onfinish?.();
};

describe("how far a press goes", () => {
  it("is 3 px per side on the longer edge, and never under 94%", () => {
    expect(pressScale(358, 136)).toBeCloseTo(1 - 6 / 358, 6);
    expect(pressScale(300, 50)).toBeCloseTo(0.98, 6);
    expect(pressScale(50, 300)).toBeCloseTo(0.98, 6);
    expect(pressScale(100, 100)).toBeCloseTo(0.94, 6);
    expect(pressScale(44, 44)).toBe(0.94);
    expect(pressScale(0, 0)).toBe(1);
  });
});

describe("the press", () => {
  it("goes in under the finger and comes back when it lifts", () => {
    setup();
    fireEvent.pointerDown(screen.getByText("Open"), at(100, 25));
    expect(played).toHaveLength(1);
    expect(played[0]?.frames).toEqual([{ transformOrigin: "50% 50%" }, { transformOrigin: "50% 50%", scale: 0.98 }]);
    expect(played[0]?.timing).toMatchObject({ duration: 100, fill: "forwards" });
    arrive();
    expect(played).toHaveLength(1);
    fireEvent.pointerUp(screen.getByText("Open"), at(100, 25));
    expect(played[0]?.cancel).toHaveBeenCalled();
    expect(played[1]?.timing).toMatchObject({ duration: 200 });
    expect(played[1]?.timing.fill).toBeUndefined();
  });

  it("lets a quick tap go all the way in before it comes back", () => {
    setup();
    fireEvent.pointerDown(screen.getByText("Open"), at(100, 25));
    fireEvent.pointerUp(screen.getByText("Open"), at(100, 25));
    expect(played).toHaveLength(1);
    arrive();
    expect(played).toHaveLength(2);
  });

  it("lets go when the page scrolls, when the gesture is taken, and when the finger leaves", () => {
    const { view } = setup();
    for (const end of [
      () => fireEvent.scroll(view.container),
      () => fireEvent.pointerCancel(document, at(100, 25)),
      () => fireEvent.pointerMove(document, at(100, 59)),
    ]) {
      played = [];
      fireEvent.pointerDown(screen.getByText("Open"), at(100, 25));
      arrive();
      fireEvent.pointerMove(document, at(100, 57));
      expect(played).toHaveLength(1);
      end();
      expect(played).toHaveLength(2);
      fireEvent.pointerUp(document, at(100, 25));
      expect(played).toHaveLength(2);
    }
  });

  it("does not answer for what is disabled, for text, for another button of the mouse or for a second finger", () => {
    setup();
    fireEvent.pointerDown(screen.getByText("Off"), at(100, 25));
    fireEvent.pointerDown(screen.getByText("Paused"), at(100, 25));
    fireEvent.pointerDown(screen.getByText("Text"), at(100, 25));
    fireEvent.pointerDown(screen.getByText("Open"), { ...at(100, 25), button: 2 });
    expect(played).toHaveLength(0);
    fireEvent.pointerDown(screen.getByText("Open"), at(100, 25));
    fireEvent.pointerDown(screen.getByText("Open"), at(120, 25, 2));
    arrive();
    fireEvent.pointerUp(document, at(120, 25, 2));
    expect(played).toHaveLength(1);
  });

  it("shrinks towards the edge the finger is on, so the tap is not lost to what is behind", () => {
    setup();
    for (const [x, y, origin] of [[1, 25, "0% 50%"], [299, 25, "100% 50%"], [150, 49, "50% 100%"], [2, 3, "0% 0%"], [7, 7, "50% 50%"]] as const) {
      played = [];
      fireEvent.pointerDown(screen.getByText("Open"), at(x, y));
      expect(played[0]?.frames.map((frame) => frame.transformOrigin)).toEqual([origin, origin]);
      arrive();
      fireEvent.pointerUp(document, at(x, y));
      expect(played[1]?.frames.map((frame) => frame.transformOrigin)).toEqual([origin, origin]);
    }
  });

  it("dims and does not move with Reduce Motion", () => {
    reduce = true;
    setup();
    fireEvent.pointerDown(screen.getByText("Open"), at(100, 25));
    expect(played[0]?.frames).toMatchObject([{}, { opacity: 0.7 }]);
  });

  it("changes nothing of what a tap does", () => {
    const { onClick } = setup();
    fireEvent.click(screen.getByText("Open"));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(played).toHaveLength(0);
  });
});
