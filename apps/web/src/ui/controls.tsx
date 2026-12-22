/** Buttons and form controls in walnut, parchment and brass. Native elements wherever possible. */

import {
  forwardRef,
  useId,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";

import { useMessages } from "../i18n/useMessages.js";
import { Tooltip } from "./overlays.js";

type ButtonVariant = "primary" | "secondary" | "quiet" | "danger";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: "sm" | "md" | "lg";
  /** Shows a spinner and blocks clicks while work is in flight. */
  busy?: boolean;
  icon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "secondary",
    size = "md",
    busy = false,
    icon,
    className,
    children,
    disabled,
    ...rest
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      className={["btn", `btn-${variant}`, `btn-${size}`, className].filter(Boolean).join(" ")}
      disabled={disabled}
      aria-busy={busy || undefined}
      data-busy={busy || undefined}
      {...rest}
      onClick={busy ? undefined : rest.onClick}
    >
      {busy ? <span className="spinner" aria-hidden="true" /> : icon}
      <span>{children}</span>
    </button>
  );
});

export interface IconButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "aria-label"
> {
  /** Required: an icon alone has no accessible name. Also shown as the tooltip. */
  label: string;
  variant?: ButtonVariant;
  children: ReactNode;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, variant = "secondary", className, children, ...rest },
  ref,
) {
  return (
    <Tooltip content={label}>
      <button
        ref={ref}
        type="button"
        aria-label={label}
        className={["icon-button", `btn-${variant}`, className].filter(Boolean).join(" ")}
        {...rest}
      >
        <span aria-hidden="true">{children}</span>
      </button>
    </Tooltip>
  );
});

interface FieldShellProps {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
  required?: boolean | undefined;
  children: (ids: { input: string; describedBy: string | undefined }) => ReactNode;
}

function FieldShell({ label, hint, error, required, children }: FieldShellProps) {
  const t = useMessages();
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;
  return (
    <div className="field" data-invalid={error ? true : undefined}>
      <label className="field-label" htmlFor={`${id}-input`}>
        {label}
        {required && <span className="field-required"> ({t("ui.required")})</span>}
      </label>
      {children({ input: `${id}-input`, describedBy })}
      {hint && (
        <p id={hintId} className="field-hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "id"> {
  label: string;
  hint?: string;
  error?: string;
}

export function TextField({ label, hint, error, required, ...rest }: TextFieldProps) {
  return (
    <FieldShell label={label} hint={hint} error={error} required={required}>
      {({ input, describedBy }) => (
        <input
          id={input}
          className="input"
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          required={required}
          {...rest}
        />
      )}
    </FieldShell>
  );
}

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "id"> {
  label: string;
  hint?: string;
  options: readonly { value: string; label: string }[];
}

/** A native select: keyboard, screen readers and phone pickers all work without extra code. */
export function Select({ label, hint, options, ...rest }: SelectProps) {
  return (
    <FieldShell label={label} hint={hint}>
      {({ input, describedBy }) => (
        <span className="select">
          <select id={input} className="input" aria-describedby={describedBy} {...rest}>
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </span>
      )}
    </FieldShell>
  );
}

export interface ToggleProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}

/** An on/off switch: a button with the switch role, so Space and Enter both flip it. */
export function Toggle({ label, checked, onChange, disabled }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className="toggle"
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span className="toggle-track" aria-hidden="true">
        <span className="toggle-thumb" />
      </span>
      <span>{label}</span>
    </button>
  );
}

export interface StepperProps {
  /** What is counted, used in the button labels: "One more Brick". */
  name: string;
  value: number;
  min?: number;
  max?: number;
  onChange: (value: number) => void;
  icon?: ReactNode;
}

/** A count chooser for cards: minus, the number, plus. The number itself is a spin button. */
export function Stepper({ name, value, min = 0, max = 99, onChange, icon }: StepperProps) {
  const t = useMessages();
  const set = (next: number) => onChange(Math.min(max, Math.max(min, next)));
  return (
    <div className="stepper" role="group" aria-label={name}>
      {icon && <span className="stepper-icon">{icon}</span>}
      <button
        type="button"
        className="stepper-button"
        aria-label={t("ui.decrease", { name })}
        disabled={value <= min}
        onClick={() => set(value - 1)}
      >
        <span aria-hidden="true">−</span>
      </button>
      <span
        className="stepper-value"
        role="spinbutton"
        tabIndex={0}
        aria-label={name}
        aria-valuenow={value}
        aria-valuemin={min}
        aria-valuemax={max}
        onKeyDown={(event) => {
          const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[event.key];
          if (step !== undefined) {
            set(value + step);
            event.preventDefault();
          } else if (event.key === "Home") set(min);
          else if (event.key === "End") set(max);
        }}
      >
        {value}
      </span>
      <button
        type="button"
        className="stepper-button"
        aria-label={t("ui.increase", { name })}
        disabled={value >= max}
        onClick={() => set(value + 1)}
      >
        <span aria-hidden="true">+</span>
      </button>
    </div>
  );
}

export function Badge({
  tone = "brass",
  children,
}: {
  tone?: "brass" | "parchment" | "danger" | "success";
  children: ReactNode;
}) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}
