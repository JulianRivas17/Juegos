import "./dice.css";

import { motion, useReducedMotion } from "motion/react";

import {
  DIE_VALUES,
  FACE_NORMALS,
  dieRotation,
  rotateVector,
  type DieValue,
} from "./orientation.js";

/** The resting table view, high enough that the upper face reads first. Matches `.die-view`. */
const VIEW = { rotateX: -52, rotateY: -20 };
const LIGHT = [-0.42, -0.72, 0.55] as const;

/** Pip cells on a 3x3 grid, numbered left to right, top to bottom. */
const PIPS: Readonly<Record<DieValue, readonly number[]>> = {
  1: [4],
  2: [2, 6],
  3: [2, 4, 6],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

interface DieProps {
  value: DieValue;
  /** Increases with every throw; zero shows the die at rest. */
  throwIndex: number;
  spin?: 1 | -1;
}

export function Die({ value, throwIndex, spin = 1 }: DieProps) {
  const reduced = useReducedMotion() ?? false;
  const rotation = dieRotation(value, throwIndex, spin);
  const tumbling = throwIndex > 0 && !reduced;

  const shade = (face: DieValue) => {
    const [x, y, z] = rotateVector(rotateVector(FACE_NORMALS[face], rotation), VIEW);
    const light = x * LIGHT[0] + y * LIGHT[1] + z * LIGHT[2];
    return Math.min(0.36, Math.max(0, 0.62 - light) * 0.42);
  };

  return (
    <span className="die" data-value={value}>
      <motion.span
        key={`shadow-${throwIndex}`}
        className="die-shadow"
        initial={tumbling ? { scale: 1, opacity: 0.55 } : false}
        animate={
          tumbling ? { scale: [1, 0.5, 1, 0.78, 1], opacity: [0.55, 0.2, 0.55, 0.38, 0.55] } : {}
        }
        transition={{ duration: 1.25, times: [0, 0.3, 0.6, 0.78, 1] }}
      />
      <motion.span
        key={`hop-${throwIndex}`}
        className="die-hop"
        initial={tumbling ? { x: -46 * spin, y: 0, rotateZ: 0 } : false}
        animate={
          tumbling
            ? {
                x: 0,
                y: [0, -74, 0, -22, 0, -5, 0],
                rotateZ: [0, 18 * spin, -8 * spin, 5 * spin, 0],
              }
            : {}
        }
        transition={{
          x: { duration: 1.2, ease: "easeOut" },
          y: { duration: 1.3, times: [0, 0.27, 0.56, 0.7, 0.83, 0.91, 1], ease: "easeInOut" },
          rotateZ: { duration: 1.25 },
        }}
      >
        <span className="die-view">
          <motion.span
            className="die-cube"
            initial={false}
            animate={{ rotateX: rotation.rotateX, rotateY: rotation.rotateY }}
            transition={tumbling ? { duration: 1.25, ease: [0.2, 0.65, 0.25, 1] } : { duration: 0 }}
          >
            {/* Three inner slabs close the gaps left by the rounded face corners. */}
            <span className="die-core die-core-x" />
            <span className="die-core die-core-y" />
            <span className="die-core die-core-z" />
            {DIE_VALUES.map((face) => (
              <span key={face} className={`die-face die-face-${face}`}>
                {Array.from({ length: 9 }, (_, cell) => (
                  <span key={cell} className={PIPS[face].includes(cell) ? "pip" : undefined} />
                ))}
                <span className="die-shade" style={{ opacity: shade(face) }} />
              </span>
            ))}
          </motion.span>
        </span>
      </motion.span>
    </span>
  );
}
