import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import { bankJobs, roomImpulse } from "../src/sound/music/instruments.js";
import { PIECE_IDS, composePiece, playlist } from "../src/sound/music/score.js";

/** Fingerprints of the approved music. Any change to how the score lays out notes breaks these. */
const fingerprint = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);

describe("approved score", () => {
  it("lays out exactly the notes the user approved", () => {
    const pieces = Object.fromEntries(
      ["preview", "table-1", "x"].flatMap((seed) =>
        PIECE_IDS.map((id) => [`${seed}:${id}`, fingerprint(composePiece(id, seed))]),
      ),
    );
    expect(pieces).toEqual(GOLDEN.pieces);
    expect(fingerprint(playlist("table-1", 12))).toBe(GOLDEN.playlist);
  });

  it("renders exactly the instrument samples the user approved", () => {
    const hash = createHash("sha256");
    for (const [key, make] of bankJobs()) {
      hash.update(key);
      hash.update(Buffer.from(make().buffer));
    }
    for (const channel of roomImpulse(48000)) hash.update(Buffer.from(channel.buffer));
    expect(hash.digest("hex").slice(0, 16)).toBe("b7a3c72c73c09fbc");
  }, 120_000);
});

const GOLDEN = {
  pieces: {
    "preview:lantern": "e534573bf6b9eaa8",
    "preview:tide": "8c14e218509e8297",
    "preview:night": "7039616fa5051148",
    "table-1:lantern": "e92702c92353375e",
    "table-1:tide": "573d2698137831c7",
    "table-1:night": "e8f36562564128c5",
    "x:lantern": "abd1bfb96d4a158a",
    "x:tide": "c8691b9f06ee04ae",
    "x:night": "af1893de6306683a",
  },
  playlist: "ce8475be04c650a0",
};
