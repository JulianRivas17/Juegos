/**
 * Pan and zoom for the board: drag, pinch, wheel and keyboard. A pointer only becomes a
 * drag after it travels past a threshold, and the click that ends a drag is swallowed, so a
 * tap on a target is never mistaken for a pan.
 */
import { useEffect, useRef, useState, type RefObject } from "react";

export interface Camera {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}

export const HOME: Camera = { x: 0, y: 0, scale: 1 };
export const MIN_SCALE = 1;
export const MAX_SCALE = 3;
/** Movement in CSS pixels before a press counts as a drag. Touch is less steady than a mouse. */
export const DRAG_THRESHOLD = { mouse: 5, touch: 10 } as const;

/** Keeps the zoomed board covering its frame: no pulling it away into empty space. */
export function clampCamera(camera: Camera, width: number, height: number): Camera {
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, camera.scale));
  const clamp = (value: number, size: number) => Math.min(0, Math.max(size - size * scale, value));
  return { scale, x: clamp(camera.x, width), y: clamp(camera.y, height) };
}

/** Zoom by `factor` keeping the screen point (`px`, `py`) fixed under the pointer. */
export function zoomAt(camera: Camera, factor: number, px: number, py: number): Camera {
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, camera.scale * factor));
  const ratio = scale / camera.scale;
  return { scale, x: px - (px - camera.x) * ratio, y: py - (py - camera.y) * ratio };
}

/** Decides from the distance travelled whether a press has become a drag. */
export function isDrag(dx: number, dy: number, pointerType: string): boolean {
  const limit = pointerType === "mouse" ? DRAG_THRESHOLD.mouse : DRAG_THRESHOLD.touch;
  return Math.hypot(dx, dy) > limit;
}

interface Gesture {
  pointers: Map<number, { x: number; y: number }>;
  start: Camera;
  origin: { x: number; y: number };
  pinch: { distance: number; mid: { x: number; y: number } } | null;
  dragging: boolean;
}

export function useCamera(frame: RefObject<HTMLElement | null>) {
  const [camera, setCameraState] = useState<Camera>(HOME);
  const gesture = useRef<Gesture | null>(null);
  const swallowClick = useRef(false);

  const cameraRef = useRef(camera);
  useEffect(() => {
    cameraRef.current = camera;
  }, [camera]);
  /** Applies a change, kept within bounds for the frame as it is now. */
  const update = (node: HTMLElement | null, next: Camera | ((current: Camera) => Camera)) =>
    setCameraState((current) => {
      const box = node?.getBoundingClientRect();
      const value = typeof next === "function" ? next(current) : next;
      return clampCamera(value, box?.width ?? 1, box?.height ?? 1);
    });

  useEffect(() => {
    const node = frame.current;
    if (!node) return;
    const setCamera = (next: Camera | ((current: Camera) => Camera)) => update(node, next);
    const local = (event: { clientX: number; clientY: number }) => {
      const box = node.getBoundingClientRect();
      return { x: event.clientX - box.left, y: event.clientY - box.top };
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0 && event.pointerType === "mouse") return;
      const current = gesture.current;
      const point = local(event);
      if (!current) {
        // A new gesture: a click left over from an earlier pan (touch fires none) must not
        // swallow this one.
        swallowClick.current = false;
        gesture.current = {
          pointers: new Map([[event.pointerId, point]]),
          start: cameraRef.current,
          origin: point,
          pinch: null,
          dragging: false,
        };
        return;
      }
      current.pointers.set(event.pointerId, point);
      if (current.pointers.size === 2) {
        const [a, b] = [...current.pointers.values()] as [typeof point, typeof point];
        current.pinch = {
          distance: Math.hypot(a.x - b.x, a.y - b.y) || 1,
          mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        };
        current.start = cameraRef.current;
        current.dragging = true;
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      const current = gesture.current;
      if (!current?.pointers.has(event.pointerId)) return;
      // A mouse released somewhere this element never heard about: the gesture is over.
      if (event.pointerType === "mouse" && event.buttons === 0) {
        gesture.current = null;
        return;
      }
      const point = local(event);
      current.pointers.set(event.pointerId, point);
      if (current.pinch && current.pointers.size >= 2) {
        const [a, b] = [...current.pointers.values()] as [typeof point, typeof point];
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const zoomed = zoomAt(
          current.start,
          distance / current.pinch.distance,
          current.pinch.mid.x,
          current.pinch.mid.y,
        );
        setCamera({
          ...zoomed,
          x: zoomed.x + mid.x - current.pinch.mid.x,
          y: zoomed.y + mid.y - current.pinch.mid.y,
        });
        return;
      }
      const dx = point.x - current.origin.x;
      const dy = point.y - current.origin.y;
      if (!current.dragging && !isDrag(dx, dy, event.pointerType)) return;
      if (!current.dragging) {
        current.dragging = true;
        node.setPointerCapture?.(event.pointerId);
      }
      setCamera({ ...current.start, x: current.start.x + dx, y: current.start.y + dy });
    };

    const onPointerEnd = (event: PointerEvent) => {
      // A target losing its implicit touch capture to the viewport is not the end of anything.
      if (event.type === "lostpointercapture" && event.target !== node) return;
      const current = gesture.current;
      if (!current?.pointers.has(event.pointerId)) return;
      current.pointers.delete(event.pointerId);
      // Only a released drag is followed by a click to swallow; a cancel never is.
      if (current.dragging && event.type === "pointerup") swallowClick.current = true;
      if (event.type !== "pointerup") {
        gesture.current = null;
        return;
      }
      if (current.pointers.size === 0) gesture.current = null;
      else if (current.pinch) {
        // One finger left after a pinch: continue as a pan from here.
        const [rest] = [...current.pointers.values()];
        current.pinch = null;
        current.start = cameraRef.current;
        current.origin = rest ?? current.origin;
      }
    };

    const onClick = (event: MouseEvent) => {
      if (!swallowClick.current) return;
      swallowClick.current = false;
      event.stopPropagation();
      event.preventDefault();
    };

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const point = local(event);
      const factor = Math.exp(-event.deltaY * (event.deltaMode === 1 ? 0.05 : 0.0015));
      setCamera((current) => zoomAt(current, factor, point.x, point.y));
    };

    // The viewport clips its content; focusing a far target must never scroll it.
    const onScroll = () => {
      node.scrollLeft = 0;
      node.scrollTop = 0;
    };
    // A resize or rotation changes the bounds; keep the zoomed board covering its frame.
    const resize =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => setCamera((current) => current));
    resize?.observe(node);

    node.addEventListener("pointerdown", onPointerDown);
    node.addEventListener("pointermove", onPointerMove);
    node.addEventListener("pointerup", onPointerEnd);
    node.addEventListener("pointercancel", onPointerEnd);
    node.addEventListener("lostpointercapture", onPointerEnd);
    window.addEventListener("pointerup", onPointerEnd);
    node.addEventListener("click", onClick, true);
    node.addEventListener("wheel", onWheel, { passive: false });
    node.addEventListener("scroll", onScroll);
    return () => {
      resize?.disconnect();
      node.removeEventListener("pointerdown", onPointerDown);
      node.removeEventListener("pointermove", onPointerMove);
      node.removeEventListener("pointerup", onPointerEnd);
      node.removeEventListener("pointercancel", onPointerEnd);
      node.removeEventListener("lostpointercapture", onPointerEnd);
      window.removeEventListener("pointerup", onPointerEnd);
      node.removeEventListener("click", onClick, true);
      node.removeEventListener("wheel", onWheel);
      node.removeEventListener("scroll", onScroll);
    };
  }, [frame]);

  const setCamera = (next: Camera | ((current: Camera) => Camera)) => update(frame.current, next);
  const size = () => {
    const box = frame.current?.getBoundingClientRect();
    return { width: box?.width ?? 1, height: box?.height ?? 1 };
  };
  const zoomBy = (factor: number) => {
    const { width, height } = size();
    setCamera((current) => zoomAt(current, factor, width / 2, height / 2));
  };
  const panBy = (dx: number, dy: number) =>
    setCamera((current) => ({ ...current, x: current.x + dx, y: current.y + dy }));
  const reset = () => setCamera(HOME);

  /** Brings a point given as a fraction of the board (0 to 1) into view when zoomed in. */
  const reveal = (fx: number, fy: number) => {
    const { width, height } = size();
    setCamera((current) => {
      if (current.scale === 1) return current;
      const sx = current.x + fx * width * current.scale;
      const sy = current.y + fy * height * current.scale;
      const margin = 0.18;
      const inside =
        sx > width * margin &&
        sx < width * (1 - margin) &&
        sy > height * margin &&
        sy < height * (1 - margin);
      if (inside) return current;
      return {
        ...current,
        x: width / 2 - fx * width * current.scale,
        y: height / 2 - fy * height * current.scale,
      };
    });
  };

  return { camera, zoomBy, panBy, reset, reveal };
}
