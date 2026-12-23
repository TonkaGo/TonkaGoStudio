// AddressFields: the one structured-address form element of the
// studio (street, house number, postal box, ZIP, city, country).
// The country is the global CountryPicker (search + flags). Values
// are flat field-scoped strings via get/set callbacks so the same
// component serves object fields (address_* names), the shop admin
// customer dialog and any future form — never build a second
// address form. The serialized storage is one text field per part
// (see shop classes shop_customer/shop_order: <prefix>_street etc.).
import { t, useT } from "../i18n";
import { CountryPicker } from "./CountryPicker";

export interface AddressParts {
  street: string;
  houseNumber: string;
  postalBox: string;
  zip: string;
  city: string;
  country: string; // ISO alpha-2 code, "" = unset
}

export const EMPTY_ADDRESS: AddressParts = {
  street: "",
  houseNumber: "",
  postalBox: "",
  zip: "",
  city: "",
  country: "",
};

/** Format structured parts as a one-line postal address (display). */
export function formatAddress(parts: AddressParts): string {
  const lines: string[] = [];
  if (parts.postalBox) {
    lines.push(t("address.postal_box_line", { number: parts.postalBox }));
  } else if (parts.street) {
    lines.push(parts.houseNumber ? `${parts.street} ${parts.houseNumber}` : parts.street);
  }
  const cityLine = [parts.zip, parts.city].filter(Boolean).join(" ");
  if (cityLine) lines.push(cityLine);
  if (parts.country) lines.push(parts.country.toUpperCase());
  return lines.join(", ");
}

export function AddressFields({
  value,
  onChange,
  disabled = false,
  required = false,
}: {
  value: AddressParts;
  onChange: (next: AddressParts) => void;
  disabled?: boolean;
  required?: boolean;
}) {
  const t = useT();
  const set = (patch: Partial<AddressParts>) => onChange({ ...value, ...patch });
  const mark = required ? " *" : "";

  return (
    <div className="address-fields">
      <div className="address-row address-row-street">
        <label className="address-field address-field-street">
          <span>{t("address.street")}{mark}</span>
          <input
            value={value.street}
            disabled={disabled}
            required={required}
            autoComplete="street-address"
            onChange={(event) => set({ street: event.target.value })}
          />
        </label>
        <label className="address-field address-field-house">
          <span>{t("address.house_number")}{mark}</span>
          <input
            value={value.houseNumber}
            disabled={disabled}
            required={required}
            autoComplete="address-line2"
            onChange={(event) => set({ houseNumber: event.target.value })}
          />
        </label>
      </div>
      <label className="address-field">
        <span>{t("address.postal_box")}</span>
        <input
          value={value.postalBox}
          disabled={disabled}
          autoComplete="postal-code"
          onChange={(event) => set({ postalBox: event.target.value })}
        />
      </label>
      <div className="address-row address-row-city">
        <label className="address-field address-field-zip">
          <span>{t("address.zip")}{mark}</span>
          <input
            value={value.zip}
            disabled={disabled}
            required={required}
            autoComplete="postal-code"
            inputMode="numeric"
            onChange={(event) => set({ zip: event.target.value })}
          />
        </label>
        <label className="address-field address-field-city">
          <span>{t("address.city")}{mark}</span>
          <input
            value={value.city}
            disabled={disabled}
            required={required}
            autoComplete="address-level2"
            onChange={(event) => set({ city: event.target.value })}
          />
        </label>
        <label className="address-field address-field-country">
          <span>{t("address.country")}{mark}</span>
          <CountryPicker
            value={value.country}
            disabled={disabled}
            onChange={(code) => set({ country: code })}
          />
        </label>
      </div>
    </div>
  );
}
