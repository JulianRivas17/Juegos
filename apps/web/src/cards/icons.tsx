/** Small resource chips for steppers, costs and counters. */
import { RESOURCES, type Resource } from "@bgp/game-hex/board";
import type { ReactNode } from "react";

import { ResourceIcon } from "../board/Harbor.js";

export function ResourceChip({ resource }: { resource: Resource }) {
  return (
    <span className={`cost-chip mini-${resource}`} aria-hidden="true">
      <svg viewBox="-16 -16 32 32">
        <ResourceIcon type={resource} />
      </svg>
    </span>
  );
}

export const RESOURCE_ICONS = Object.fromEntries(
  RESOURCES.map((resource) => [resource, <ResourceChip key={resource} resource={resource} />]),
) as Record<Resource, ReactNode>;
