import { describe, expect, test } from "bun:test";

import { formatSize } from "../src/studio/features/assets/AssetGridTab";

describe("formatSize", () => {
  test("uses the largest fitting unit with two decimals", () => {
    expect(formatSize(0)).toBe("0 B");
    expect(formatSize(512)).toBe("512 B");
    expect(formatSize(1536)).toBe("1.50 KB");
    expect(formatSize(5 * 1024 * 1024)).toBe("5.00 MB");
    expect(formatSize(1.5 * 1024 ** 3)).toBe("1.50 GB");
    expect(formatSize(2 * 1024 ** 4)).toBe("2.00 TB");
    expect(formatSize(1500 * 1024 ** 4)).toBe("1500.00 TB");
  });

  test("does not show 1024.00 of a smaller unit", () => {
    expect(formatSize(1024 ** 2 - 1)).toBe("1.00 MB");
    expect(formatSize(1024 ** 3 - 1)).toBe("1.00 GB");
  });
});
