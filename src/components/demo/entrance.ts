"use client";

import type { CSSProperties } from "react";
import { createContext, useContext, useEffect, useRef } from "react";

/**
 * Home's entrance from the splash: its blocks come in one after another, once. It plays only while `entering`
 * is true, which the shell sets at the hand over and clears when the last block has landed, or as soon as Home
 * is left. A change of tab, a return to Home or a resized window never plays it again.
 */
export interface Entrance {
  readonly entering: boolean;
  readonly done: () => void;
}

export const EntranceContext = createContext<Entrance>({ entering: false, done: () => undefined });

/** What a block takes to come in at its turn; nothing at all when Home is simply there. */
export type EnterProps = { readonly "data-enter"?: string; readonly style?: CSSProperties };

/** For the screen that enters: gives each block its turn, and ends the entrance if the screen is left. */
export function useEntrance(): (turn: number) => EnterProps {
  const { entering, done } = useContext(EntranceContext);
  const leaving = useRef<number | undefined>(undefined);
  useEffect(() => {
    // Left for good, not looked at twice by React in development: then the entrance is over.
    window.clearTimeout(leaving.current);
    return () => {
      leaving.current = window.setTimeout(done, 0);
    };
  }, [done]);
  return (turn) => (entering ? { "data-enter": "", style: { "--enter": turn } as CSSProperties } : {});
}
