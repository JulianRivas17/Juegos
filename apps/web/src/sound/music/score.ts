/**
 * The music, as data: three original pieces for the table, each composed by hand as melodies,
 * chord progressions and textures, then laid out as timed notes. Pure and seeded: the same seed
 * always gives the same score. Playback lives elsewhere.
 *
 * Every melody here was written for this project. Repeats vary with the seed (ornaments, dropped
 * voices, a different lead instrument) but the composed lines stay recognizable.
 */

export type Instrument = "flute" | "lute" | "harp" | "drone" | "drum";
export type Voice = "melody" | "bass" | "chord" | "drone" | "drum";
export type PieceId = "lantern" | "tide" | "night";
export const PIECE_IDS: readonly PieceId[] = ["lantern", "tide", "night"];

export interface Note {
  /** Seconds from the start of the piece. */
  readonly start: number;
  readonly duration: number;
  /** MIDI note number; the drum uses 0 for its low stroke and 1 for its rim. */
  readonly midi: number;
  /** 0 to 1. */
  readonly velocity: number;
  readonly instrument: Instrument;
  readonly voice: Voice;
}

export interface Phrase {
  /** Seconds from the start of the piece where the phrase ends. */
  readonly end: number;
  /** Pitch class (0 = C) the phrase must end on. */
  readonly cadence: number;
  /** The last melody note of the phrase, as laid out. */
  readonly last: number;
}

export interface Piece {
  readonly id: PieceId;
  readonly bpm: number;
  /** Units per bar and the length of one unit in beats. */
  readonly meter: string;
  /** Pitch classes of the mode. */
  readonly mode: readonly number[];
  /** Pitch classes allowed outside the mode on purpose. None of the pieces uses any. */
  readonly chromatic: readonly number[];
  readonly duration: number;
  readonly notes: readonly Note[];
  readonly phrases: readonly Phrase[];
}

/** Playable ranges, in MIDI numbers. */
export const RANGES: Readonly<Record<Instrument, readonly [number, number]>> = {
  flute: [60, 91],
  lute: [40, 81],
  harp: [36, 93],
  drone: [38, 57],
  drum: [0, 1],
};

/** Mulberry32: tiny, fast and the same everywhere. */
export function seeded(seed: string): () => number {
  let a = 2166136261;
  for (const char of seed) a = Math.imul(a ^ char.charCodeAt(0), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NAMES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "F#5" -> 78. */
export function midi(name: string): number {
  const match = /^([A-G])(#|b)?(-?\d)$/.exec(name);
  if (!match) throw new RangeError(`Bad note ${name}`);
  const [, letter = "C", accidental, octave = "4"] = match;
  return (
    12 * (Number(octave) + 1) +
    (NAMES[letter] ?? 0) +
    (accidental === "#" ? 1 : accidental === "b" ? -1 : 0)
  );
}

interface Token {
  /** Null for a rest. */
  readonly pitch: number | null;
  readonly units: number;
}

/** Bars of "Note-units" tokens separated by "|": "A4-2 D5-1 F5-2 E5-1 | ...". */
function parse(line: string): Token[][] {
  return line.split("|").map((bar) =>
    bar
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((token) => {
        const [name = "", units = "1"] = token.split("-");
        return { pitch: name === "r" ? null : midi(name), units: Number(units) };
      }),
  );
}

interface Section {
  /** Melody, one bar per "|". */
  readonly melody: string;
  /** One chord root and quality per bar: "Dm G Dm Am". */
  readonly chords: string;
  /** Cadence pitch class at the end of each phrase (one phrase per four bars). */
  readonly cadences: readonly string[];
}

interface Design {
  readonly id: PieceId;
  readonly bpm: number;
  /** Units per bar. */
  readonly bar: number;
  /** Beats per unit at the given bpm. */
  readonly unit: number;
  readonly meter: string;
  readonly mode: readonly string[];
  readonly drone: readonly string[];
  readonly sections: Readonly<Record<string, Section>>;
  /** Sections in order; a trailing prime marks a varied repeat. */
  readonly form: readonly string[];
  /** Accompaniment: unit offsets in the bar for the bass and for the chord voices. */
  readonly pattern: {
    readonly bass: number;
    readonly bassUnits: number;
    readonly chords: readonly (readonly [offset: number, voice: number])[];
  };
  readonly drum: readonly (readonly [offset: number, stroke: number, velocity: number])[];
  readonly lead: Instrument;
  readonly accompaniment: Instrument;
  /** Units at or above which a note counts as sustained. */
  readonly sustain: number;
  /** Loudness of the melody and the bass, so the tune always leads the texture. */
  readonly balance: {
    readonly melody: number;
    readonly bass: number;
    readonly chords: number;
    readonly drone: number;
  };
}

/*
 * Harbor Lantern: a gentle 6/8 in D Dorian. The motif rises from the fifth through the tonic to
 * the third (A-D-F) and falls back by a step; the B section climbs into the relative major.
 */
const LANTERN: Design = {
  id: "lantern",
  bpm: 60,
  bar: 6,
  unit: 1 / 3,
  meter: "6/8",
  mode: ["D", "E", "F", "G", "A", "B", "C"],
  drone: ["D3", "A3"],
  lead: "flute",
  accompaniment: "lute",
  sustain: 3,
  balance: { melody: 0.64, bass: 0.48, chords: 0.34, drone: 0.3 },
  sections: {
    A: {
      melody:
        "A4-2 D5-1 F5-2 E5-1 | D5-2 B4-1 G4-3 | A4-2 F4-1 A4-2 C5-1 | C5-2 B4-1 A4-3 | " +
        "A4-2 D5-1 F5-2 G5-1 | A5-2 G5-1 D5-3 | E5-2 G5-1 E5-2 C5-1 | D5-6",
      chords: "Dm G Dm Am Dm G C Dm",
      cadences: ["A", "D"],
    },
    B: {
      melody:
        "C6-3 A5-2 F5-1 | G5-3 E5-2 C5-1 | D5-2 G5-1 B5-2 A5-1 | A5-3 F5-3 | " +
        "C6-2 D6-1 C6-2 A5-1 | G5-2 A5-1 G5-2 E5-1 | D5-2 E5-1 G5-2 B5-1 | A5-6",
      chords: "F C G Dm F C G Am",
      cadences: ["F", "A"],
    },
  },
  form: ["A", "A'", "B", "A'", "B'", "A"],
  pattern: {
    bass: 0,
    bassUnits: 3,
    chords: [
      [2, 0],
      [3, 1],
      [4, 2],
      [5, 1],
    ],
  },
  drum: [
    [0, 0, 0.7],
    [3, 0, 0.4],
    [5, 1, 0.25],
  ],
};

/*
 * Low Tide Air: a slow G Mixolydian air in 3/4. Long flute lines over the flat seventh; the
 * phrases close with the F-to-G step that gives the mode its colour.
 */
const TIDE: Design = {
  id: "tide",
  bpm: 66,
  bar: 3,
  unit: 1,
  meter: "3/4",
  mode: ["G", "A", "B", "C", "D", "E", "F"],
  drone: ["G2", "D3"],
  lead: "flute",
  accompaniment: "harp",
  sustain: 2,
  balance: { melody: 0.66, bass: 0.42, chords: 0.3, drone: 0.3 },
  sections: {
    A: {
      melody:
        "D5-2 B4-1 | C5-2 A4-1 | G4-1 E5-2 | D5-3 | B4-2 G4-1 | A4-1 C5-1 F5-1 | F5-2 D5-1 | G5-3",
      chords: "G F C G Em F Dm G",
      cadences: ["D", "G"],
    },
    B: {
      melody:
        "E5-1 G5-1 C6-1 | B5-2 G5-1 | A5-1 F5-1 C5-1 | D5-3 | E5-2 G5-1 | A5-2 E5-1 | F5-1 A5-1 C6-1 | B5-2 D5-1",
      chords: "C G F G C Am F G",
      cadences: ["D", "D"],
    },
  },
  form: ["A", "A'", "B", "A'"],
  pattern: {
    bass: 0,
    bassUnits: 3,
    chords: [
      [1, 0],
      [1, 1],
      [2, 2],
    ],
  },
  drum: [],
};

/*
 * Night Watch: a sparse A Aeolian piece in 4/4 for harp, with the flute only in the middle.
 * Every phrase leaves room; the drone is a single open A.
 */
const NIGHT: Design = {
  id: "night",
  bpm: 60,
  bar: 8,
  unit: 1 / 2,
  meter: "4/4",
  mode: ["A", "B", "C", "D", "E", "F", "G"],
  drone: ["A2"],
  lead: "harp",
  accompaniment: "harp",
  sustain: 4,
  balance: { melody: 0.9, bass: 0.22, chords: 0.14, drone: 0.16 },
  sections: {
    A: {
      melody:
        "E5-2 A5-2 r-4 | C6-2 A5-2 F5-4 | E5-2 G5-2 r-4 | B4-4 r-4 | " +
        "E5-2 A5-2 C6-2 B5-2 | A5-4 F5-4 | D5-2 F5-2 E5-2 D5-2 | A4-8",
      chords: "Am F C Em Am F Dm Am",
      cadences: ["B", "A"],
    },
    B: {
      melody:
        "A5-4 C6-4 | G5-6 E5-2 | D5-4 B4-4 | C5-4 A4-4 | " +
        "F5-2 A5-2 C6-4 | E6-4 D6-2 C6-2 | A5-4 F5-2 D5-2 | E5-8",
      chords: "F C G Am F C Dm Em",
      cadences: ["A", "E"],
    },
  },
  form: ["A", "B", "A'"],
  pattern: {
    bass: 0,
    bassUnits: 8,
    chords: [
      [2, 0],
      [4, 1],
      [6, 2],
    ],
  },
  drum: [],
};

export const DESIGNS: Readonly<Record<PieceId, Design>> = {
  lantern: LANTERN,
  tide: TIDE,
  night: NIGHT,
};

const pc = (value: number) => ((value % 12) + 12) % 12;

/** Triad pitch classes for "Dm", "G", "C". */
function triad(symbol: string): number[] {
  const root = NAMES[symbol[0] ?? "C"] ?? 0;
  const third = symbol.endsWith("m") ? 3 : 4;
  return [root, root + third, root + 7].map(pc);
}

/**
 * Three chord voices between G3 and D5, each moving to the nearest tone of the next chord so
 * the accompaniment leads smoothly instead of jumping between root positions.
 */
function voiceLead(previous: readonly number[], chord: readonly number[]): number[] {
  const candidates = (pitchClass: number) => {
    const list: number[] = [];
    for (let note = 55; note <= 74; note++) if (pc(note) === pitchClass) list.push(note);
    return list;
  };
  let best: number[] = [];
  let bestCost = Infinity;
  const permutations = [
    [0, 1, 2],
    [0, 2, 1],
    [1, 0, 2],
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0],
  ];
  for (const order of permutations) {
    const target = order.map((i) => chord[i] ?? 0);
    const voices = previous.map((from, v) =>
      candidates(target[v] ?? 0).reduce((a, b) =>
        Math.abs(b - from) < Math.abs(a - from) ? b : a,
      ),
    );
    const sorted = [...voices].sort((a, b) => a - b);
    if (new Set(sorted).size < 3) continue;
    const cost = voices.reduce((sum, note, v) => sum + Math.abs(note - (previous[v] ?? note)), 0);
    if (cost < bestCost) {
      bestCost = cost;
      best = sorted;
    }
  }
  return best;
}

/** The scale step from `from` toward `to`, inside the mode. */
function stepToward(from: number, to: number, mode: readonly number[]): number | null {
  const direction = Math.sign(to - from);
  if (direction === 0) return null;
  for (let note = from + direction; note !== to; note += direction) {
    if (mode.includes(pc(note))) return note;
  }
  return null;
}

/**
 * Lays out a piece. Repeats marked with a prime vary with the seed: passing tones fill some
 * thirds, the lead may change instrument, and a voice of the texture may rest.
 */
export function composePiece(id: PieceId, seed: string): Piece {
  const design = DESIGNS[id];
  const random = seeded(`${seed}:${id}`);
  const mode = design.mode.map((name) => NAMES[name] ?? 0);
  const secondsPerUnit = (60 / design.bpm) * design.unit;
  const notes: Note[] = [];
  const phrases: Phrase[] = [];
  let time = 0;
  let voices = [62, 65, 69];

  design.form.forEach((name, sectionIndex) => {
    const varied = name.endsWith("'");
    const section = design.sections[name.replace("'", "")];
    if (!section) throw new RangeError(`No section ${name}`);
    const bars = parse(section.melody);
    const chords = section.chords.split(/\s+/);
    const last = sectionIndex === design.form.length - 1;
    // What this repeat changes.
    const lead: Instrument =
      varied && random() < 0.5 ? (design.lead === "flute" ? "harp" : "flute") : design.lead;
    const dropDrum = varied && random() < 0.4;
    const dropDrone = varied && random() < 0.3;
    const ornament = varied ? 0.35 : 0;
    const sectionStart = time;

    bars.forEach((tokens, barIndex) => {
      const barStart = time;
      const chord = triad(chords[barIndex] ?? "C");
      voices = voiceLead(voices, chord);
      const finalBar = last && barIndex === bars.length - 1;
      // Melody, with passing tones in some thirds on repeats. Phrase endings stay untouched.
      let offset = 0;
      tokens.forEach((token, i) => {
        const next = tokens[i + 1] ?? bars[barIndex + 1]?.[0];
        const phraseEnd = (barIndex + 1) % 4 === 0 && i === tokens.length - 1;
        if (token.pitch !== null) {
          const pitch =
            lead === "flute" && token.pitch < RANGES.flute[0] ? token.pitch + 12 : token.pitch;
          const passing =
            next?.pitch != null && token.units >= 2 && !phraseEnd && random() < ornament
              ? stepToward(token.pitch, next.pitch, mode)
              : null;
          const units = passing === null ? token.units : token.units - 1;
          notes.push({
            start: barStart + offset * secondsPerUnit,
            duration: units * secondsPerUnit * (finalBar && phraseEnd ? 1.6 : 1),
            midi: pitch,
            velocity: Math.min(1, design.balance.melody + (offset === 0 ? 0.08 : 0)),
            instrument: lead,
            voice: "melody",
          });
          if (passing !== null) {
            notes.push({
              start: barStart + (offset + units) * secondsPerUnit,
              duration: secondsPerUnit,
              midi: lead === "flute" && passing < RANGES.flute[0] ? passing + 12 : passing,
              velocity: design.balance.melody * 0.75,
              instrument: lead,
              voice: "melody",
            });
          }
          if (phraseEnd) {
            const cadence = section.cadences[Math.floor(barIndex / 4)] ?? "C";
            phrases.push({
              end: barStart + (offset + token.units) * secondsPerUnit,
              cadence: NAMES[cadence] ?? 0,
              last: pitch,
            });
          }
        }
        offset += token.units;
      });

      // Bass: the chord root in the low octave, held through the bar.
      const root = chord[0] ?? 0;
      const bass = 40 + pc(root - 4);
      notes.push({
        start: barStart + design.pattern.bass * secondsPerUnit,
        duration: design.pattern.bassUnits * secondsPerUnit,
        midi: bass,
        velocity: design.balance.bass,
        instrument: design.accompaniment,
        voice: "bass",
      });
      // Chord voices, short and plucked, following the voice-led triad.
      for (const [unit, voice] of design.pattern.chords) {
        notes.push({
          start: barStart + unit * secondsPerUnit,
          duration: secondsPerUnit,
          midi: voices[voice] ?? 62,
          velocity: design.balance.chords,
          instrument: design.accompaniment,
          voice: "chord",
        });
      }
      if (!dropDrum) {
        for (const [unit, stroke, velocity] of design.drum) {
          notes.push({
            start: barStart + unit * secondsPerUnit,
            duration: 0.4,
            midi: stroke,
            velocity: velocity * (barIndex % 4 === 3 && unit > 0 ? 0.6 : 1),
            instrument: "drum",
            voice: "drum",
          });
        }
      }
      time = barStart + design.bar * secondsPerUnit;
    });

    if (!dropDrone) {
      for (const name of design.drone) {
        notes.push({
          start: sectionStart,
          duration: time - sectionStart,
          midi: midi(name),
          velocity: design.balance.drone,
          instrument: "drone",
          voice: "drone",
        });
      }
    }
  });

  // The final note rings on a little past the last bar.
  const duration = Math.max(time, ...notes.map((note) => note.start + note.duration)) + 1.5;
  return {
    id,
    bpm: design.bpm,
    meter: design.meter,
    mode,
    chromatic: [],
    duration,
    notes: notes.sort((a, b) => a.start - b.start),
    phrases,
  };
}

/** Is this note long enough to count as a held voice for clash checks? */
export function sustained(piece: Piece, note: Note): boolean {
  const design = DESIGNS[piece.id];
  return (
    note.voice !== "chord" &&
    note.voice !== "drum" &&
    note.duration >= design.sustain * (60 / design.bpm) * design.unit - 1e-6
  );
}

/**
 * The order pieces play in: shuffled with the seed, never the same piece twice in a row, with a
 * rest of 6 to 15 seconds after each.
 */
export function playlist(
  seed: string,
  count: number,
  previous: PieceId | null = null,
): { id: PieceId; rest: number }[] {
  const random = seeded(`${seed}:playlist`);
  const list: { id: PieceId; rest: number }[] = [];
  let last = previous;
  for (let i = 0; i < count; i++) {
    const choices = PIECE_IDS.filter((id) => id !== last);
    const id = choices[Math.floor(random() * choices.length)] ?? "lantern";
    list.push({ id, rest: 6 + random() * 9 });
    last = id;
  }
  return list;
}
