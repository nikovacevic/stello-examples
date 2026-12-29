// @vitest-environment node
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp, parseOptions } from "../server.js";

describe("parseOptions", () => {
  it("reads the flags stello passes", () => {
    expect(parseOptions(["--port", "9000", "--zip", "02134"])).toEqual({ port: 9000, zip: "02134" });
  });

  it.each([
    [["--port", "nope"], /--port/],
    [["--port", "70000"], /--port/],
    [["--zip", "123"], /--zip/],
    [["--color", "red"], /--color/],
  ])("rejects %j", (argv, message) => {
    expect(() => parseOptions(argv)).toThrow(message);
  });
});

describe("server", () => {
  let root, server;

  // Not fetch, which would tidy "../" out of the path before sending it.
  const get = (url) =>
    new Promise((resolve, reject) => {
      request({ port: server.address().port, host: "127.0.0.1", path: url }, async (res) => {
        let body = "";
        for await (const chunk of res) body += chunk;
        resolve({ status: res.statusCode, type: res.headers["content-type"], body });
      })
        .on("error", reject)
        .end();
    });

  beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), "weather-"));
    const dist = path.join(root, "dist");
    await writeFile(path.join(root, "secret.txt"), "secret");
    await mkdir(dist);
    await writeFile(path.join(dist, "index.html"), "<h1>hi</h1>");
    server = createApp({ zip: "02134", dist });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  });

  afterAll(async () => {
    server.close();
    await rm(root, { recursive: true });
  });

  it("serves the page and the ZIP code it was started with", async () => {
    expect(await get("/")).toMatchObject({ status: 200, body: "<h1>hi</h1>" });
    expect(JSON.parse((await get("/config.json")).body)).toEqual({ zip: "02134" });
  });

  it.each(["/missing.js", "/../secret.txt", "/%2e%2e%2fsecret.txt", "/%"])(
    "returns 404 for %s",
    async (url) => {
      expect((await get(url)).status).toBe(404);
    },
  );
});
