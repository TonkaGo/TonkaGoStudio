import { expect, test } from "bun:test";
import { embedSrc, parseEmbedURL } from "../src/studio/features/documents/editableEmbed";

test("embed parser recognizes youtube, vimeo and dailymotion urls", () => {
  expect(parseEmbedURL("https://www.youtube.com/watch?v=dQw4w9WgXcQ")?.id).toBe("dQw4w9WgXcQ");
  expect(parseEmbedURL("https://youtu.be/dQw4w9WgXcQ")?.type).toBe("youtube");
  expect(parseEmbedURL("https://www.youtube.com/shorts/dQw4w9WgXcQ")?.id).toBe("dQw4w9WgXcQ");
  expect(embedSrc(parseEmbedURL("https://youtu.be/dQw4w9WgXcQ")!)).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
  expect(parseEmbedURL("https://vimeo.com/123456789")?.type).toBe("vimeo");
  expect(embedSrc(parseEmbedURL("https://player.vimeo.com/video/123456789")!)).toBe("https://player.vimeo.com/video/123456789");
  expect(parseEmbedURL("https://www.dailymotion.com/video/x8abc12")?.id).toBe("x8abc12");
  expect(embedSrc(parseEmbedURL("https://dai.ly/x8abc12")!)).toBe("https://www.dailymotion.com/embed/video/x8abc12");
});

test("embed parser rejects unknown hosts and garbage", () => {
  expect(parseEmbedURL("https://example.com/video")).toBeNull();
  expect(parseEmbedURL("not a url")).toBeNull();
  expect(parseEmbedURL("")).toBeNull();
  expect(parseEmbedURL("ftp://youtube.com/watch?v=dQw4w9WgXcQ")).toBeNull();
});
