// StylePicker: the colour styles as small previews, light mode on the left
// and dark mode on the right half.
import type { CSSProperties } from "react";

import { useT } from "../../i18n";
import { availableStyles, styleTokens, type StudioStyle } from "../../ui/studioStyles";
import { useStudioThemeStore } from "../../ui/useStudioTheme";

function previewColors(style: StudioStyle, dark: boolean): CSSProperties {
  return Object.fromEntries(
    Object.entries(styleTokens(style, dark)).map(([name, value]) => [`--tonkago-color-${name}`, value]),
  ) as CSSProperties;
}

export function StylePicker({ value, onChange }: { value: string; onChange: (key: string) => void }) {
  const t = useT();
  const config = useStudioThemeStore((state) => state.config);
  return (
    <fieldset className="style-picker">
      <legend><strong>{t("profile.style")}</strong><span className="hint">{t("profile.style_hint")}</span></legend>
      <div className="style-picker-options">
        {availableStyles(config).map((style) => (
          <label key={style.key} className="style-picker-option">
            <input type="radio" name="studio-style" value={style.key} checked={style.key === value} onChange={() => onChange(style.key)} />
            <span className="style-picker-preview" aria-hidden="true">
              {[false, true].map((dark) => (
                <span key={String(dark)} className={dark ? "style-picker-half is-dark" : "style-picker-half"} style={previewColors(style, dark)}>
                  <i /><i /><i />
                </span>
              ))}
            </span>
            <span>{style.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
