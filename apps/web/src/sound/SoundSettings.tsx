/** Mute and per-category volume, saved on this device. */
import { useId } from "react";

import { useMessages } from "../i18n/useMessages.js";
import { Toggle } from "../ui/controls.js";
import { updateSoundSettings, useSoundSettings } from "./player.js";
import { SOUND_CATEGORIES, type SoundCategory } from "./registry.js";

export function SoundSettings() {
  const t = useMessages();
  const settings = useSoundSettings();
  const id = useId();
  const name = (category: SoundCategory) => t(`sound.category.${category}`);
  return (
    <div className="sound-settings">
      <Toggle
        label={t("sound.mute")}
        checked={settings.muted}
        onChange={(muted) => updateSoundSettings((current) => ({ ...current, muted }))}
      />
      {SOUND_CATEGORIES.map((category) => (
        <div key={category} className="sound-row">
          <Toggle
            label={name(category)}
            checked={settings.enabled[category]}
            disabled={settings.muted}
            onChange={(on) =>
              updateSoundSettings((current) => ({
                ...current,
                enabled: { ...current.enabled, [category]: on },
              }))
            }
          />
          <label className="visually-hidden" htmlFor={`${id}-${category}`}>
            {t("sound.volume", { name: name(category) })}
          </label>
          <input
            id={`${id}-${category}`}
            className="range"
            type="range"
            min={0}
            max={100}
            step={5}
            value={Math.round(settings.volume[category] * 100)}
            disabled={settings.muted || !settings.enabled[category]}
            aria-valuetext={`${Math.round(settings.volume[category] * 100)} %`}
            onChange={(event) =>
              updateSoundSettings((current) => ({
                ...current,
                volume: { ...current.volume, [category]: Number(event.target.value) / 100 },
              }))
            }
          />
        </div>
      ))}
    </div>
  );
}
