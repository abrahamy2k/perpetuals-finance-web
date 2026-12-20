// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { SheetDialog } from "./Sheet";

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
