import { useId, useRef, useState, type DragEvent } from "react";

import { useT } from "../i18n";
import { formatBytes } from "../shared/formatBytes";
import { clearDropMark, showDrop } from "./dragDrop";
import { fileProblem, fileTypes } from "./fileRules";
import { Icon } from "./Icon";
import { StudioButton } from "./StudioButton";

export interface FileInputProps {
  file: File | null;
  onChange: (file: File | null) => void;
  /** Allowed types like in the native input: ".csv,.json,image/*". */
  accept?: string;
  maxBytes?: number;
  disabled?: boolean;
  ariaLabel: string;
  /** Message of the form, for example a missing required file. */
  error?: string;
}

// The one field for choosing a file: drop it or select it. Type and size are
// checked before the file is passed on. This only helps the user; the server
// has to check every upload itself.
export function FileInput({ file, onChange, accept = "", maxBytes, disabled = false, ariaLabel, error }: FileInputProps) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const [problem, setProblem] = useState("");
  const types = fileTypes(accept).join(", ");
  const limits = [types, maxBytes && t("files.at_most", { size: formatBytes(maxBytes) })].filter(Boolean).join(" · ");
  const message = problem || error;

  const take = (files: FileList | null) => {
    const next = files?.[0];
    if (!next || disabled) return;
    if (files.length > 1) {
      setProblem(t("files.only_one"));
      return;
    }
    const kind = fileProblem(next, accept, maxBytes);
    if (kind) {
      setProblem(kind === "type"
        ? t("files.wrong_type", { name: next.name, types })
        : t("files.too_large", { name: next.name, size: formatBytes(next.size), max: formatBytes(maxBytes ?? 0) }));
      return;
    }
    setProblem("");
    onChange(next);
  };
  const remove = () => {
    setProblem("");
    onChange(null);
    input.current?.focus();
  };
  const hasFile = (event: DragEvent) => event.dataTransfer.types.includes("Files");

  return (
    <div className="file-input">
      <div
        className={`file-input-zone${file ? " has-file" : ""}${disabled ? " is-disabled" : ""}`}
        onDragOver={event => { if (hasFile(event)) showDrop(event, disabled ? "invalid" : "into"); }}
        onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node)) clearDropMark(); }}
        onDrop={event => {
          if (!hasFile(event)) return;
          event.preventDefault();
          event.stopPropagation();
          clearDropMark();
          take(event.dataTransfer.files);
        }}
      >
        <Icon name={file ? "description" : "upload_file"} aria-hidden />
        <label>
          <input
            ref={input}
            type="file"
            accept={accept || undefined}
            disabled={disabled}
            aria-label={ariaLabel}
            aria-describedby={hintId}
            aria-invalid={Boolean(message) || undefined}
            onChange={event => {
              take(event.target.files);
              // The same file can be chosen again after a correction.
              event.target.value = "";
            }}
          />
          <strong>{file ? file.name : t("files.drop")}</strong>
          <span id={hintId}>{file ? `${formatBytes(file.size)} · ${t("files.replace")}` : limits}</span>
        </label>
        {file && (
          <StudioButton variant="icon-button" icon="close" disabled={disabled}
            aria-label={t("files.remove")} title={t("files.remove")} onClick={remove} />
        )}
      </div>
      {message && <small className="studio-field-error" role="alert">{message}</small>}
    </div>
  );
}
