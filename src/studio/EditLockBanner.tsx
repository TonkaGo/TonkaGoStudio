// Edit-lock banner: shown when another user holds the element lock.
import { useT } from "./i18n";
import { Icon } from "./ui/Icon";
import { StudioButton } from "./ui/StudioButton";

interface Props {
  holder: string;
  onTakeover: () => void;
}

export function EditLockBanner({ holder, onTakeover }: Props) {
  const t = useT();
  return (
    <div className="editlock-banner" role="alert">
      <Icon name="lock" />
      <span>
        {t("editlock.locked_prefix")} <strong>{holder}</strong> {t("editlock.edited_suffix")}
      </span>
      <StudioButton onClick={onTakeover}>
        {t("editlock.takeover")}
      </StudioButton>
    </div>
  );
}
