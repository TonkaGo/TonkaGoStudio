import { describe, expect, it } from "bun:test";

import { buildObjectData } from "../src/studio/features/objects/objectData";
import { formatAddress, EMPTY_ADDRESS } from "../src/studio/ui/AddressFields";

describe("formatAddress", () => {
  it("formats street addresses on one line", () => {
    expect(formatAddress({
      street: "Bahnhofstrasse", houseNumber: "12", postalBox: "",
      zip: "8001", city: "Zürich", country: "ch",
    })).toBe("Bahnhofstrasse 12, 8001 Zürich, CH");
  });

  it("prefers the postal box over the street", () => {
    expect(formatAddress({
      street: "Hauptstrasse", houseNumber: "3", postalBox: "1234",
      zip: "3000", city: "Bern", country: "CH",
    })).toBe("Postfach 1234, 3000 Bern, CH");
  });

  it("returns empty for an empty address", () => {
    expect(formatAddress(EMPTY_ADDRESS)).toBe("");
  });
});

describe("structured address object fields", () => {
  it("buildObjectData keeps address_* parts incl. country code", () => {
    const definition = {
      fields: [
        { name: "address_street", type: "input" },
        { name: "address_house_number", type: "input" },
        { name: "address_zip", type: "input" },
        { name: "address_city", type: "input" },
        { name: "address_country", type: "country" },
        { name: "address_postal_box", type: "input" },
      ],
    };
    const result = buildObjectData(
      definition as never,
      {
        address_street: "Bahnhofstrasse",
        address_house_number: "12",
        address_zip: "8001",
        address_city: "Zürich",
        address_country: "CH",
        address_postal_box: "",
      },
      {},
    );
    expect(result).toEqual({
      address_street: "Bahnhofstrasse",
      address_house_number: "12",
      address_zip: "8001",
      address_city: "Zürich",
      address_country: "CH",
      address_postal_box: "",
    });
  });
});
