/** A paper game card that tilts under the pointer and flips in place. */
import "./cards.css";

import { motion, useMotionValue, useReducedMotion, useSpring } from "motion/react";
import { useState, type PointerEvent, type ReactNode } from "react";

interface CardProps {
  label: string;
  front: ReactNode;
  back: ReactNode;
}

const TILT = 14;

export function Card({ label, front, back }: CardProps) {
  const [flipped, setFlipped] = useState(false);
  const reduced = useReducedMotion() ?? false;
  const tiltX = useMotionValue(0);
  const tiltY = useMotionValue(0);
  const rotateX = useSpring(tiltX, { stiffness: 260, damping: 22 });
  const rotateY = useSpring(tiltY, { stiffness: 260, damping: 22 });

  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (reduced || event.pointerType === "touch") return;
    const box = event.currentTarget.getBoundingClientRect();
    tiltY.set(((event.clientX - box.left) / box.width - 0.5) * TILT * 2);
    tiltX.set((0.5 - (event.clientY - box.top) / box.height) * TILT * 2);
  };
  const rest = () => {
    tiltX.set(0);
    tiltY.set(0);
  };

  return (
    <button
      type="button"
      className="card"
      aria-pressed={flipped}
      onClick={() => setFlipped((value) => !value)}
      onPointerMove={onPointerMove}
      onPointerLeave={rest}
    >
      <motion.span className="card-tilt" style={{ rotateX, rotateY }}>
        <motion.span
          className="card-flip"
          initial={false}
          animate={{
            rotateY: flipped ? 180 : 0,
            z: reduced ? 0 : [0, 50, 0],
          }}
          transition={reduced ? { duration: 0 } : { duration: 0.65, ease: [0.4, 0.1, 0.2, 1] }}
        >
          <span className="card-face card-front" aria-hidden={flipped}>
            {front}
          </span>
          <span className="card-face card-back" aria-hidden={!flipped}>
            {back}
          </span>
          {/* Read after the visible text, so the name always contains what is shown. */}
          <span className="visually-hidden">{label}</span>
        </motion.span>
      </motion.span>
    </button>
  );
}
