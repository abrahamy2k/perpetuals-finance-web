"use client";

import { useId } from "react";

export interface SegmentOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly disabled?: boolean | undefined;
  /** Shown under the group when the option is disabled. */
  readonly reason?: string | undefined;
}

interface SegmentedProps<T extends string> {
  readonly legend: string;
  readonly name: string;
  readonly value: T;
  readonly options: readonly SegmentOption<T>[];
  readonly onChange: (value: T) => void;
  readonly hint?: string | undefined;
}

/**
 * A group of native radio buttons drawn as a segmented control: arrow keys,
 * focus and screen reader semantics come from the platform.
 */
export function Segmented<T extends string>({ legend, name, value, options, onChange, hint }: SegmentedProps<T>) {
  const hintId = useId();
  const reasons = options.filter((option) => option.disabled && option.reason);
  const describedBy = hint || reasons.length > 0 ? hintId : undefined;

  return (
    <fieldset className="min-w-0" aria-describedby={describedBy}>
      <legend className="type-title-section mb-8 text-text-secondary">{legend}</legend>
      <div
        className={`grid gap-4 rounded-[var(--radius-lg)] bg-surface-glass p-4 ${options.length === 4 ? "grid-cols-2 sm:grid-cols-4" : options.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}
      >
        {options.map((option) => (
          <label
            key={option.value}
            className="relative min-h-44 min-w-0 cursor-pointer rounded-[var(--radius-md)] has-disabled:cursor-not-allowed"
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              disabled={option.disabled}
              onChange={() => onChange(option.value)}
              className="peer absolute inset-0 m-0 cursor-[inherit] appearance-none rounded-[var(--radius-md)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text-accent"
            />
            <span className="type-label-chip pointer-events-none flex h-full items-center justify-center rounded-[var(--radius-md)] px-8 text-center text-text-secondary transition-colors duration-150 ease-out peer-checked:bg-fill-primary peer-checked:text-text-primary peer-disabled:text-text-muted peer-disabled:line-through">
              {option.label}
            </span>
          </label>
        ))}
      </div>
      {describedBy ? (
        <div id={hintId} className="type-caption-default mt-8 text-text-secondary">
          {hint ? <p>{hint}</p> : null}
          {reasons.map((option) => (
            <p key={option.value}>
              {option.label}: {option.reason}
            </p>
          ))}
        </div>
      ) : null}
    </fieldset>
  );
}

interface ToggleProps {
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly hint?: string | undefined;
  readonly disabled?: boolean | undefined;
}

/** A native checkbox with the role of a switch. */
export function Toggle({ label, checked, onChange, hint, disabled }: ToggleProps) {
  const hintId = useId();
  return (
    <label className="flex min-h-44 cursor-pointer items-start justify-between gap-16 has-disabled:cursor-not-allowed">
      <span className="flex flex-col gap-2 pt-4">
        <span className="type-body-default text-text-primary">{label}</span>
        {hint ? (
          <span id={hintId} className="type-caption-default text-text-secondary">
            {hint}
          </span>
        ) : null}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        aria-describedby={hint ? hintId : undefined}
        onChange={(event) => onChange(event.target.checked)}
        className="relative mt-4 h-28 w-48 shrink-0 cursor-[inherit] appearance-none rounded-full bg-surface-glass-strong transition-colors duration-150 ease-out before:absolute before:top-2 before:left-2 before:size-24 before:rounded-full before:bg-text-primary before:transition-transform before:duration-150 before:ease-out checked:bg-fill-primary checked:before:translate-x-20 disabled:opacity-50"
      />
    </label>
  );
}
