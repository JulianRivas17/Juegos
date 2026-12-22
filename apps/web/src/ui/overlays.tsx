/**
 * Dialog, bottom sheet, tooltip and toast. Radix supplies the parts that are easy to get
 * wrong: focus trapping and return, Escape, outside clicks, live regions and swipe.
 */
import * as RadixDialog from "@radix-ui/react-dialog";
import * as RadixToast from "@radix-ui/react-toast";
import * as RadixTooltip from "@radix-ui/react-tooltip";
import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";

import { useMessages } from "../i18n/useMessages.js";

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  /** Buttons along the bottom. */
  actions?: ReactNode;
  /** A sheet rises from the bottom edge; best for choices on a phone. */
  variant?: "dialog" | "sheet";
}

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  actions,
  variant = "dialog",
}: DialogProps) {
  const t = useMessages();
  // A controlled dialog has no Radix trigger, so it remembers what had focus to return there.
  const returnTo = useRef<HTMLElement | null>(null);
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="overlay" />
        <RadixDialog.Content
          className={variant === "sheet" ? "sheet" : "dialog"}
          {...(description ? {} : { "aria-describedby": undefined })}
          onOpenAutoFocus={() => {
            returnTo.current =
              document.activeElement instanceof HTMLElement ? document.activeElement : null;
          }}
          onCloseAutoFocus={(event) => {
            if (!returnTo.current?.isConnected) return;
            event.preventDefault();
            returnTo.current.focus();
          }}
        >
          {variant === "sheet" && <span className="sheet-grip" aria-hidden="true" />}
          <RadixDialog.Title className="dialog-title">{title}</RadixDialog.Title>
          {description && (
            <RadixDialog.Description className="dialog-description">
              {description}
            </RadixDialog.Description>
          )}
          <div className="dialog-body">{children}</div>
          {actions && <div className="dialog-actions">{actions}</div>}
          <RadixDialog.Close className="icon-button dialog-close" aria-label={t("ui.close")}>
            <span aria-hidden="true">×</span>
          </RadixDialog.Close>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

export function TooltipProvider({ children }: { children: ReactNode }) {
  return (
    <RadixTooltip.Provider delayDuration={350} skipDelayDuration={200}>
      {children}
    </RadixTooltip.Provider>
  );
}

/** A short hint on hover and keyboard focus. Never the only place information lives. */
export function Tooltip({ content, children }: { content: ReactNode; children: ReactElement }) {
  return (
    <RadixTooltip.Root>
      <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
      <RadixTooltip.Portal>
        <RadixTooltip.Content className="tooltip" sideOffset={6}>
          {content}
          <RadixTooltip.Arrow className="tooltip-arrow" />
        </RadixTooltip.Content>
      </RadixTooltip.Portal>
    </RadixTooltip.Root>
  );
}

export interface ToastMessage {
  id: number;
  title: string;
  body?: string;
  tone?: "info" | "success" | "danger";
}

const ToastContext = createContext<(toast: Omit<ToastMessage, "id">) => void>(() => {});

export const useToast = () => useContext(ToastContext);

let nextToast = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const t = useMessages();
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const push = useCallback((toast: Omit<ToastMessage, "id">) => {
    setToasts((list) => [...list.slice(-2), { ...toast, id: nextToast++ }]);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      <RadixToast.Provider swipeDirection="right" duration={5000} label={t("ui.notifications")}>
        {children}
        {toasts.map((toast) => (
          <RadixToast.Root
            key={toast.id}
            className={`toast toast-${toast.tone ?? "info"}`}
            onOpenChange={(open) => {
              if (!open) setToasts((list) => list.filter((item) => item.id !== toast.id));
            }}
          >
            <RadixToast.Title className="toast-title">{toast.title}</RadixToast.Title>
            {toast.body && (
              <RadixToast.Description className="toast-body">{toast.body}</RadixToast.Description>
            )}
            <RadixToast.Close className="icon-button toast-close" aria-label={t("ui.dismiss")}>
              <span aria-hidden="true">×</span>
            </RadixToast.Close>
          </RadixToast.Root>
        ))}
        <RadixToast.Viewport className="toast-viewport" />
      </RadixToast.Provider>
    </ToastContext.Provider>
  );
}
