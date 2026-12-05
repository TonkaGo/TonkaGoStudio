// Edit-lock banner: shown when another user holds the element lock.
import { Icon } from "./ui/Icon";

interface Props {
  holder: string;
  onTakeover: () => void;
}

export function EditLockBanner({ holder, onTakeover }: Props) {
  return (
    <div className="editlock-banner" role="alert">
      <Icon name="lock" />
      <span>
        Das Element wird gerade von <strong>{holder}</strong> bearbeitet.
      </span>
      <button type="button" onClick={onTakeover}>
        Sperre übernehmen
      </button>
    </div>
  );
}
