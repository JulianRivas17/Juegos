/** Panels, tabs and the states a panel shows while it has nothing or is still loading. */
import * as RadixTabs from "@radix-ui/react-tabs";
import type { ReactNode } from "react";

import { useMessages } from "../i18n/useMessages.js";

export function Panel({
  title,
  actions,
  children,
  tone = "walnut",
  labelledBy,
}: {
  title?: string;
  actions?: ReactNode;
  children: ReactNode;
  tone?: "walnut" | "parchment";
  labelledBy?: string;
}) {
  return (
    <section className={`panel panel-${tone}`} aria-label={labelledBy ? undefined : title}>
      {(title || actions) && (
        <header className="panel-header">
          {title && <h2 className="panel-title">{title}</h2>}
          {actions}
        </header>
      )}
      {children}
    </section>
  );
}

export interface TabItem {
  value: string;
  label: string;
  content: ReactNode;
}

/** Arrow keys move between tabs, Tab moves into the panel: handled by Radix. */
export function Tabs({
  label,
  items,
  value,
  onValueChange,
}: {
  label: string;
  items: readonly TabItem[];
  value?: string;
  onValueChange?: (value: string) => void;
}) {
  return (
    <RadixTabs.Root
      className="tabs"
      {...(value === undefined ? { defaultValue: items[0]?.value } : { value })}
      {...(onValueChange ? { onValueChange } : {})}
    >
      <RadixTabs.List className="tabs-list" aria-label={label}>
        {items.map((item) => (
          <RadixTabs.Trigger key={item.value} value={item.value} className="tabs-trigger">
            {item.label}
          </RadixTabs.Trigger>
        ))}
      </RadixTabs.List>
      {items.map((item) => (
        <RadixTabs.Content key={item.value} value={item.value} className="tabs-content">
          {item.content}
        </RadixTabs.Content>
      ))}
    </RadixTabs.Root>
  );
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <svg viewBox="0 0 64 48" aria-hidden="true">
        <path
          d="M6 40h52"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          opacity="0.5"
        />
        <path d="M14 38l6-22 12 6 12-10 6 26Z" fill="currentColor" opacity="0.22" />
        <circle cx="46" cy="12" r="5" fill="currentColor" opacity="0.4" />
      </svg>
      <p className="empty-title">{title}</p>
      {body && <p className="empty-body">{body}</p>}
      {action}
    </div>
  );
}

export function Loading({ label }: { label?: string }) {
  const t = useMessages();
  return (
    <div className="loading" role="status">
      <span className="spinner" aria-hidden="true" />
      <span>{label ?? t("ui.loading")}</span>
    </div>
  );
}

/** Placeholder shapes for content on its way. Hidden from assistive technology. */
export function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="skeleton" aria-hidden="true">
      {Array.from({ length: lines }, (_, i) => (
        <span key={i} style={{ width: `${92 - i * 17}%` }} />
      ))}
    </div>
  );
}
