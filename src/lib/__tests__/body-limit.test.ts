import { describe, expect, it } from "vitest";
import { BodyTooLargeError, readBodyLimited } from "../body-limit";

function streamOf(chunks: Uint8Array[]) {
  let i = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (i < chunks.length) controller.enqueue(chunks[i++]);
      else controller.close();
    },
  });
}

function chunkedRequest(chunks: Uint8Array[]) {
  // A stream body carries no Content-Length, like a chunked upload.
  return new Request("http://x/upload", {
    method: "POST",
    body: streamOf(chunks),
    // @ts-expect-error duplex is required by undici for stream bodies
    duplex: "half",
  });
}

describe("readBodyLimited", () => {
  it("returns a small body intact", async () => {
    const out = await readBodyLimited(chunkedRequest([new Uint8Array([1, 2]), new Uint8Array([3])]), 10);
    expect(Array.from(out)).toEqual([1, 2, 3]);
  });

  it("accepts a body of exactly the limit", async () => {
    const out = await readBodyLimited(chunkedRequest([new Uint8Array(10)]), 10);
    expect(out.length).toBe(10);
  });

  it("rejects an oversized body that has no Content-Length", async () => {
    const req = chunkedRequest([new Uint8Array(6), new Uint8Array(6)]);
    expect(req.headers.get("content-length")).toBeNull();
    await expect(readBodyLimited(req, 10)).rejects.toBeInstanceOf(BodyTooLargeError);
  });

  it("stops reading as soon as the limit is passed", async () => {
    let pulled = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled++;
        controller.enqueue(new Uint8Array(6));
      },
    });
    const req = new Request("http://x/upload", { method: "POST", body, duplex: "half" } as RequestInit);
    await expect(readBodyLimited(req, 10)).rejects.toBeInstanceOf(BodyTooLargeError);
    expect(pulled).toBeLessThan(10);
  });

  it("rejects an excessive declared Content-Length without reading", async () => {
    const req = new Request("http://x/upload", {
      method: "POST",
      body: "x",
      headers: { "content-length": "999999" },
    });
    await expect(readBodyLimited(req, 10)).rejects.toBeInstanceOf(BodyTooLargeError);
  });

  it("returns an empty array when there is no body", async () => {
    const out = await readBodyLimited(new Request("http://x/upload"), 10);
    expect(out.length).toBe(0);
  });
});
