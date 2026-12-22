#!/usr/bin/env node
/**
 * Fails when the production build contains code that must never ship to players: the
 * development studio, the rules engine or the random number generator.
 *
 *   node scripts/check-dist.mjs [dist directory]
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { argv, exit, stderr, stdout } from "node:process";

const dist = argv[2] ?? join(import.meta.dirname, "..", "dist");

/** Strings that only these modules contain, each with what it gives away. */
const MARKERS = [
  ["Island Studio", "studio catalog"],
  ["Estudio de la isla", "studio catalog"],
  ["data-terrain-sample", "studio terrain section"],
  ["engine moves played", "studio board section"],
  ["This game needs", "rules engine (game-hex setup)"],
  ["Unknown board layout", "rules engine (game-hex setup)"],
  ["PLAYER_ONLY", "rules engine (game-hex errors)"],
  ["bgp-rng/v1", "random number generator (game-core)"],
];

const files = [];
const walk = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path);
    else if (/\.(js|mjs|css|html)$/.test(entry.name)) files.push(path);
  }
};
walk(dist);

const found = [];
for (const file of files) {
  const text = readFileSync(file, "utf8");
  for (const [marker, what] of MARKERS)
    if (text.includes(marker)) found.push(`${file}: ${what} ("${marker}")`);
}

if (files.length === 0) {
  stderr.write(`No build output in ${dist}. Run the build first.\n`);
  exit(1);
}
if (found.length > 0) {
  stderr.write(`Production build contains code that must not ship:\n${found.join("\n")}\n`);
  exit(1);
}
stdout.write(`Checked ${files.length} files in ${dist}: no studio, engine or RNG code.\n`);
