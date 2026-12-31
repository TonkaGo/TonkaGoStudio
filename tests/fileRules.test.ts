import { describe, expect, test } from "bun:test";

import { fileProblem, fileTypes } from "../src/studio/ui/fileRules";

const file = (name: string, size = 10, type = "") => ({ name, size, type });

describe("file rules", () => {
  test("extensions are compared without case and only at the end", () => {
    expect(fileProblem(file("A.CSV"), ".csv, .json")).toBeUndefined();
    expect(fileProblem(file("a.csv.exe"), ".csv,.json")).toBe("type");
    expect(fileProblem(file("csv"), ".csv")).toBe("type");
  });
  test("media types with and without a wildcard", () => {
    expect(fileProblem(file("a", 1, "image/png"), "image/*")).toBeUndefined();
    expect(fileProblem(file("a", 1, "imagex/png"), "image/*")).toBe("type");
    expect(fileProblem(file("a", 1, "application/json"), "application/json")).toBeUndefined();
  });
  test("the size limit itself is allowed", () => {
    expect(fileProblem(file("a.csv", 100), ".csv", 100)).toBeUndefined();
    expect(fileProblem(file("a.csv", 101), ".csv", 100)).toBe("size");
    expect(fileProblem(file("anything", 5))).toBeUndefined();
  });
  test("readable names", () => {
    expect(fileTypes(".csv,.json,application/json,image/*")).toEqual(["CSV", "JSON", "IMAGE"]);
  });
});
