/** The sound registry: settings, a play button for each sound and its measured levels. */
import { useMessages } from "../../i18n/useMessages.js";
import { playSound } from "../../sound/player.js";
import { SOUND_IDS } from "../../sound/registry.js";
import { SoundSettings } from "../../sound/SoundSettings.js";
import report from "../../sound/assets/report.json";
import { Button } from "../../ui/controls.js";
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

export function SoundSection() {
  const t = useMessages();
  const ts = useStudioMessages();
  return (
    <div className="section-stack">
      <Panel title={t("sound.title")}>
        <p className="section-intro">{ts("sound.intro")}</p>
        <SoundSettings />
      </Panel>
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
