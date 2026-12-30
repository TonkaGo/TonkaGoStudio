import { expect, test } from "bun:test";
import { csvLines } from "../src/studio/shared/gridBatch";
import { logDownload, type LogSource } from "../src/studio/features/administration/logDownload";

const rows = [
  { id: 9, message: '=TEST("a;b")', details: { code: 12 } },
  { id: 7, message: "Grüsse\nZürich", details: null },
  { id: 5, message: "End", details: { code: 34 } },
];

const source: LogSource<typeof rows[number]> = {
  pageSize: 2,
  columns: [
    { key: "details", header: "Data" },
    { key: "subject", header: "Subject", value: row => row.message },
  ],
  readPage: async last => rows.filter(row => !last || row.id < last.id).slice(0, 2),
};

test("CSV follows the column profile, escapes text and serializes structured details across pages", async () => {
  const file = await logDownload(source, "csv", new AbortController().signal);
  expect(await file.text()).toBe([
    "Data;Subject",
    '"{""code"":12}";"\'=TEST(""a;b"")"',
    ';"Grüsse\nZürich"',
    '"{""code"":34}";End',
  ].join("\r\n"));
});

test("JSON keeps the original list records and handles exact page boundaries and empty logs", async () => {
  const signal = new AbortController().signal;
  const file = await logDownload({ ...source, pageSize: 1, readPage: async last =>
    rows.filter(row => !last || row.id < last.id).slice(0, 1) }, "json", signal);
  expect(JSON.parse(await file.text())).toEqual(rows);
  const empty = await logDownload({ ...source, readPage: async () => [] }, "json", signal);
  expect(await empty.text()).toBe("[]");
});

test("an error, repeated cursor or cancellation never returns a partial download", async () => {
  const controller = new AbortController();
  const run = (readPage: typeof source.readPage) => logDownload({ ...source, readPage }, "csv", controller.signal);
  await expect(run(async last => {
    if (last) throw new Error("failed page");
    return rows.slice(0, 2);
  })).rejects.toThrow("failed page");
  await expect(run(async () => rows.slice(0, 2))).rejects.toThrow();
  await expect(run(async () => {
    controller.abort();
    return rows;
  })).rejects.toThrow();
});

test("CSV neutralizes formula prefixes and keeps separators inside the field", () => {
  for (const start of ["=", "+", "-", "@", "＝", "＋", "－", "＠", "  =", "\u00a0@"]) {
    expect(csvLines([[start + "1"]])).toBe("'" + start + "1");
  }
  for (const start of ["\n", "\r", "\t"]) {
    expect(csvLines([[start + "1"]])).toBe("\"'" + start + "1\"");
  }
  expect(csvLines([["a,=1", "b;=1", 'c";=1']])).toBe('"a,=1";"b;=1";"c"";=1"');
});
