import { StudioSelect } from "./StudioSelect";

interface Props {
  value: number;
  sizes: readonly number[];
  label: string;
  suffix?: string;
  onChange: (size: number) => void;
}

// The owner resets its own page(s), including both sides of Dependencies.
export function PageSizeSelect({ value, sizes, label, suffix, onChange }: Props) {
  return (
    <StudioSelect
      ariaLabel={label}
      value={String(value)}
      options={sizes.map(size => ({ value: String(size), label: suffix ? size + " " + suffix : String(size) }))}
      onChange={next => {
        const size = Number(next);
        if (sizes.includes(size)) onChange(size);
      }}
    />
  );
}
