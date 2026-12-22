import { expect, test } from "bun:test";
import { licenseState } from "../src/studio/features/assets/assetLicense";
import { cleanAssetMetadata } from "../src/studio/features/assets/AssetMetadataPanel";
import { parseAssetFilter } from "../src/studio/shared/gridFilters";

test("a licence is valid through its last day", () => {
  const now = new Date(2026, 11, 22, 23, 30);
  expect(licenseState("2026-12-21", now)).toBe("expired");
  expect(licenseState("2026-12-22", now)).toBe("soon");
  expect(licenseState("2027-01-21", now)).toBe("soon");
  expect(licenseState("2027-01-22", now)).toBe("valid");
  expect(licenseState("", now)).toBe("");
  expect(licenseState(5, now)).toBe("");
});

test("empty licence fields are not stored", () => {
  expect(JSON.stringify(cleanAssetMetadata({ license: " ", license_until: "" }))).toBe("{}");
  expect(cleanAssetMetadata({ license: "CC BY", license_until: "2027-01-01" })).toMatchObject({ license: "CC BY", license_until: "2027-01-01" });
});

test("saved asset filters keep licence and duplicates", () => {
  expect(parseAssetFilter({ license: "soon", duplicates: true, missing: "license" })).toMatchObject({ license: "soon", duplicates: true, missing: "license" });
  expect(parseAssetFilter({ license: "never", duplicates: "yes" })).toMatchObject({ license: "", duplicates: false });
});
