/**
 * The sheets that are open, in the order they opened: the document lists them in another. Whoever needs to know what
 * is in front reads it here: the keyboard, the browser's Back, the focus and the news that shows over a sheet.
 */
let stack: readonly HTMLDialogElement[] = [];
const listeners = new Set<() => void>();

const isUp = (element: HTMLDialogElement) => element.isConnected && element.open && element.dataset.leaving === undefined;

/** A sheet has opened, begun to leave, or closed. */
export function sheetsChanged(): void {
  for (const listener of listeners) listener();
}

export function subscribeSheets(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

let quiet = 0;

/** Something is being sent, or drawn as it opens: news waits. Returns how it ends. */
export function hush(): () => void {
  quiet += 1;
  sheetsChanged();
  let over = false;
  return () => {
    if (over) return;
    over = true;
    quiet -= 1;
    sheetsChanged();
  };
}

let sends = 0;

/** What a sheet sent is on its way: news waits, and the sheet cannot be left. Returns how it ends. */
export function sending(): () => void {
  sends += 1;
  const release = hush();
  let over = false;
  return () => {
    if (over) return;
    over = true;
    sends -= 1;
    release();
  };
}

export const isSending = (): boolean => sends > 0;

export const isQuiet = (): boolean => quiet > 0;

export function raised(element: HTMLDialogElement): void {
  if (!stack.includes(element)) element.addEventListener("close", sheetsChanged);
  stack = [...stack.filter((other) => other !== element && other.isConnected), element];
  sheetsChanged();
}

/** The sheet in front, if one is open and not on its way out. */
export function frontSheet(): HTMLDialogElement | undefined {
  return stack.findLast(isUp);
}

export function sheetCount(): number {
  return stack.filter(isUp).length;
}

/** Leaves the sheet in front as Escape does: one that waits for an answer stays. */
export function leaveFrontSheet(): void {
  const front = frontSheet();
  if (front?.dispatchEvent(new Event("cancel", { cancelable: true }))) front.close();
}

/** Whether nothing covers it: it is in the front sheet, or on the screen with no sheet over it. */
export function isInFront(element: Element | null): boolean {
  if (!element?.isConnected) return false;
  const front = frontSheet();
  return front ? front.contains(element) : element.closest("dialog") === null;
}
