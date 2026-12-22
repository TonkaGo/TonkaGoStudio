import { expect, test } from "bun:test";
import type { ObjectDetail } from "../src/api/types";
import { workingData } from "../src/studio/features/objects/objectWorkingData";

test("an editor continues with the draft instead of the published values", () => {
  const detail = { object: { data: { title: "Published" } }, versions: [] } as unknown as ObjectDetail;
  expect(workingData(detail)).toEqual({ title: "Published" });
  expect(workingData({ ...detail, working_data: { title: "Draft" } })).toEqual({ title: "Draft" });
  expect(workingData({ ...detail, object: { ...detail.object, data: null } } as unknown as ObjectDetail)).toEqual({});
});
