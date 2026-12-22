// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { SheetDialog, openSheet } from "./Sheet";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function sheet(open: boolean, onClose = () => {}) {
  return (
    <SheetDialog open={open} labelledBy="t" onClose={onClose}>
      <h2 id="t">Title</h2>
    </SheetDialog>
  );
}

describe("sheet dialog", () => {
  it("plays the exit before it closes and unmounts the content", () => {
    vi.useFakeTimers();
    const { rerender, container } = render(sheet(true));
    const dialog = container.querySelector("dialog");
    expect(dialog?.open).toBe(true);
    rerender(sheet(false));
    expect(dialog?.dataset.leaving).toBe("true");
    expect(screen.getByText("Title")).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(220);
    });
    expect(dialog?.open).toBe(false);
    expect(dialog?.dataset.leaving).toBeUndefined();
    expect(screen.queryByText("Title")).toBeNull();
  });

  it("turns Escape into the same animated close", () => {
    const onClose = vi.fn();
    const { container } = render(sheet(true, onClose));
    const dialog = container.querySelector("dialog");
    if (!dialog) throw new Error("no dialog");
    const cancel = new Event("cancel", { cancelable: true });
    fireEvent(dialog, cancel);
    expect(cancel.defaultPrevented).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(dialog.open).toBe(true);
  });
});

describe("Reduce Motion", () => {
  it("removes transitions and animations, never shortens them", () => {
    // A transition of any length, even an instant one, paints the old value for a frame on every element.
    const css = readFileSync("src/app/globals.css", "utf8");
    const rules = [
      /@media \(prefers-reduced-motion: reduce\) \{\s*\*,[^{]*\{([^}]*)\}/.exec(css)?.[1],
      /\n\[data-motion="reduce"\] \*,[^{]*\{([^}]*)\}/.exec(css)?.[1],
    ];
    for (const rule of rules) expect(rule?.split(";").map((line) => line.trim()).filter(Boolean)).toEqual(["transition: none !important", "animation: none !important"]);
    expect(css).not.toContain("0.01ms");
  });

  it("closes a sheet at once, with nothing to wait for", () => {
    vi.useFakeTimers();
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
    const { rerender, container } = render(sheet(true));
    rerender(sheet(false));
    act(() => vi.advanceTimersByTime(17));
    expect(container.querySelector("dialog")?.open).toBe(false);
    expect(screen.queryByText("Title")).toBeNull();
    vi.unstubAllGlobals();
  });
});

describe("opening a sheet", () => {
  /** A dialog as a browser opens it: the focus goes to its first control, and the scroll follows it down. */
  function dialogWithButton() {
    const dialog = document.createElement("dialog");
    const button = document.createElement("button");
    dialog.append(button);
    document.body.append(dialog);
    dialog.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute("open", "");
      button.focus();
      this.scrollTop = 137;
    };
    return { dialog, button };
  }

  it("opens on its top, also when the focus pulled it down", () => {
    const { dialog } = dialogWithButton();
    openSheet(dialog);
    expect(dialog.scrollTop).toBe(0);
    dialog.remove();
  });

  it("leaves no control focused after a touch or a click, and keeps the focus after a key", () => {
    window.dispatchEvent(new Event("pointerdown"));
    const touched = dialogWithButton();
    openSheet(touched.dialog);
    expect(document.activeElement).not.toBe(touched.button);
    touched.dialog.remove();

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    const keyed = dialogWithButton();
    openSheet(keyed.dialog);
    expect(document.activeElement).toBe(keyed.button);
    keyed.dialog.remove();
  });

  it("does nothing to a sheet that is already open", () => {
    const { dialog } = dialogWithButton();
    openSheet(dialog);
    dialog.scrollTop = 40;
    openSheet(dialog);
    expect(dialog.scrollTop).toBe(40);
    dialog.remove();
  });
});
