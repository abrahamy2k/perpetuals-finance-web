/** The sheets that are open, in the order they opened: the document lists them in another. */
let stack: readonly HTMLDialogElement[] = [];

export function raised(element: HTMLDialogElement): void {
  stack = [...stack.filter((other) => other !== element && other.isConnected && other.open), element];
}

/** The sheet in front, if one is open and not on its way out. */
export function frontSheet(): HTMLDialogElement | undefined {
  return stack.findLast((element) => element.isConnected && element.open && element.dataset.leaving === undefined);
}

/** Whether nothing covers it: it is in the front sheet, or on the screen with no sheet over it. */
export function isInFront(element: Element | null): boolean {
  if (!element?.isConnected) return false;
  const front = frontSheet();
  return front ? front.contains(element) : element.closest("dialog") === null;
}
