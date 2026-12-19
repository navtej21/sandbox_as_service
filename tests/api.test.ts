import { describe, test, expect, afterAll } from "bun:test";
import { docker } from "../src/docker";

const base = "http://localhost:3000";
const key = process.env.API_KEY!;
const created: string[] = [];

async function call(
  method: string,
  path: string,
  opts: { key?: string | null; body?: string } = {}
) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  const k = opts.key === undefined ? key : opts.key;
  if (k !== null) headers["x-api-key"] = k;
  const r = await fetch(base + path, { method, headers, body: opts.body });
  const text = await r.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, text, json };
}

async function sandboxCount() {
  const r = await docker(["ps", "-aq", "--filter", "label=sandbox=1"]);
  return r.stdout.split("\n").filter(Boolean).length;
}

afterAll(async () => {
  for (const id of created) await call("DELETE", `/sandboxes/${id}`);
});

describe("auth and routing", () => {
  test("health is open", async () => {
    const r = await call("GET", "/health", { key: null });
    expect(r.status).toBe(200);
    expect(r.text).toBe("ok");
  });

  test("missing key gives 401", async () => {
    const r = await call("POST", "/sandboxes", { key: null });
    expect(r.status).toBe(401);
  });

  test("wrong key gives 401", async () => {
    const r = await call("POST", "/sandboxes", { key: "wrong" });
    expect(r.status).toBe(401);
  });

  test("a keyless request creates no container", async () => {
    const before = await sandboxCount();
    await call("POST", "/sandboxes", { key: null });
    expect(await sandboxCount()).toBe(before);
  });

  test("unknown routes give 404", async () => {
    const r = await call("GET", "/nope");
    expect(r.status).toBe(404);
  });
});

describe("sandbox flow", () => {
  test("create, exec, validate, delete", async () => {
    const c = await call("POST", "/sandboxes");
    expect(c.status).toBe(201);
    const id = c.json.id;
    created.push(id);

    const ok = await call("POST", `/sandboxes/${id}/exec`, { body: JSON.stringify({ cmd: "echo hi" }) });
    expect(ok.status).toBe(200);
    expect(ok.json.stdout).toBe("hi\n");
    expect(ok.json.reason).toBe("ok");

    const badJson = await call("POST", `/sandboxes/${id}/exec`, { body: "{not json" });
    expect(badJson.status).toBe(400);

    const emptyCmd = await call("POST", `/sandboxes/${id}/exec`, { body: JSON.stringify({ cmd: "" }) });
    expect(emptyCmd.status).toBe(400);

    const del = await call("DELETE", `/sandboxes/${id}`);
    expect(del.status).toBe(200);

    const again = await call("DELETE", `/sandboxes/${id}`);
    expect(again.status).toBe(404);
  }, 30_000);

  test("delete of an unknown id gives 404", async () => {
    const r = await call("DELETE", "/sandboxes/nope");
    expect(r.status).toBe(404);
  });

  // needs a server with no sandboxes yet; keep it last
  test("8 simultaneous creates give 5 created and 3 rejected", async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, () => call("POST", "/sandboxes"))
    );
    for (const r of results) if (r.status === 201) created.push(r.json.id);
    expect(results.filter((r) => r.status === 201).length).toBe(5);
    expect(results.filter((r) => r.status === 429).length).toBe(3);
  }, 60_000);
});