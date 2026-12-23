/** The sound registry: settings, a play button for each sound and its measured levels. */
import { useMessages } from "../../i18n/useMessages.js";
import { useState } from "react";

import {
  PIECE_IDS,
  retryMusic,
  skipMusic,
  startMusic,
  stopMusic,
  useMusic,
  type PieceId,
} from "../../sound/music.js";
import { playSound } from "../../sound/player.js";
import { SOUND_IDS, type SoundId } from "../../sound/registry.js";
import { SoundSettings } from "../../sound/SoundSettings.js";
import report from "../../sound/assets/report.json";
import { Button, Select } from "../../ui/controls.js";
import { Panel } from "../../ui/layout.js";
import { useStudioMessages } from "../messages.js";

type Row = {
  seconds: number;
  bytes: number;
  peakDb: number;
  rmsDb: number;
  clipped: number;
  centroid: number;
};
const LEVELS = report as Record<string, Row>;

const OVER_MUSIC: readonly SoundId[] = ["dice", "robber", "award", "victory", "card", "wood"];

function MusicPanel() {
  const t = useMessages();
  const ts = useStudioMessages();
  const music = useMusic();
  const [choice, setChoice] = useState<PieceId | "shuffle">("shuffle");
  const piece = choice === "shuffle" ? undefined : choice;
  return (
    <Panel title={ts("music.title")}>
      <p className="section-intro">{ts("music.intro")}</p>
      {!music.available && <p className="field-error">{ts("music.unavailable")}</p>}
      {music.failed && (
        <div className="demo-row" role="alert">
          <span className="field-error">{t("music.failed")}</span>
          <Button size="sm" onClick={retryMusic}>
            {t("music.retry")}
          </Button>
        </div>
      )}
      <div className="demo-grid">
        <Select
          label={ts("music.choose")}
          value={choice}
          options={[
            { value: "shuffle", label: ts("music.shuffle") },
            ...PIECE_IDS.map((id) => ({ value: id, label: t(`music.piece.${id}`) })),
          ]}
          onChange={(event) => {
            const next = event.target.value as PieceId | "shuffle";
            setChoice(next);
            if (music.playing) skipMusic(next === "shuffle" ? undefined : next);
          }}
        />
      </div>
      <div className="demo-row">
        <Button variant="primary" onClick={() => startMusic(piece)} disabled={music.playing}>
          {ts("music.play")}
        </Button>
        <Button onClick={stopMusic} disabled={!music.playing}>
          {ts("music.stop")}
        </Button>
        <Button onClick={() => skipMusic()}>{ts("music.next")}</Button>
        <span className="demo-note" role="status">
          {music.playing && music.piece
            ? ts("music.now", { piece: t(`music.piece.${music.piece}`) })
            : ts("music.idle")}
        </span>
      </div>
      <p className="tile-row-label">{ts("music.effects")}</p>
      <div className="demo-row">
        {OVER_MUSIC.map((id) => (
          <Button key={id} size="sm" onClick={() => void playSound(id)}>
            {id}
          </Button>
        ))}
      </div>
    </Panel>
  );
}

export function SoundSection() {
  const t = useMessages();
  const ts = useStudioMessages();
  return (
    <div className="section-stack">
      <Panel title={t("sound.title")}>
        <p className="section-intro">{ts("sound.intro")}</p>
        <SoundSettings />
      </Panel>
      <MusicPanel />
      <Panel title={ts("sound.table")}>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">{ts("sound.name")}</th>
                <th scope="col">{ts("sound.seconds")}</th>
                <th scope="col">{ts("sound.size")}</th>
                <th scope="col">{ts("sound.peak")}</th>
                <th scope="col">{ts("sound.rms")}</th>
                <th scope="col">{ts("sound.clipped")}</th>
                <th scope="col">{ts("sound.centroid")}</th>
              </tr>
            </thead>
            <tbody>
              {SOUND_IDS.map((id) => {
                const row = LEVELS[id];
                return (
                  <tr key={id}>
                    <th scope="row">
                      <Button
                        size="sm"
                        onClick={() => void playSound(id)}
                        aria-label={ts("sound.play", { name: id })}
                      >
                        ▶ {id}
                      </Button>
                    </th>
                    <td>{row?.seconds}</td>
                    <td>{row ? (row.bytes / 1024).toFixed(1) : ""}</td>
                    <td>{row?.peakDb}</td>
                    <td>{row?.rmsDb}</td>
                    <td>{row?.clipped}</td>
                    <td>{row?.centroid}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
