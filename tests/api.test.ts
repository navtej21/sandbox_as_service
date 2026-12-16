// Run with the server RUNNING and the same API_KEY in both processes:
//   API_KEY=... bun run src/server.ts     (terminal 1)
//   API_KEY=... bun test tests/api.test.ts (terminal 2)
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const KEY = process.env.API_KEY;
if (!KEY) throw new Error("set API_KEY (same value the server was started with)");

async function call(method: string, path: string, body?: unknown, key: string | null = KEY!) {
  const res = await fetch(BASE + path, {
    method,
    headers: { ...(key ? { "x-api-key": key } : {}), "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: any;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, text, json };
}

async function labelled() {
  const p = Bun.spawn(["docker", "ps", "-aq", "--filter", "label=sandbox=1"], { stdout: "pipe", stderr: "pipe" });
  const out = await new Response(p.stdout).text();
  await p.exited;
  return out.split(/\s+/).filter(Boolean);
}

async function cleanup() {
  // delete through the API so the server's map is emptied too
  const ps = Bun.spawn(["docker", "ps", "-a", "--filter", "label=sandbox=1", "--format", "{{.Names}}"], { stdout: "pipe" });
  const names = (await new Response(ps.stdout).text()).split(/\s+/).filter((n) => n.startsWith("sbx-"));
  await Promise.all(names.map((n) => call("DELETE", `/sandboxes/${n.slice(4)}`)));
}

beforeAll(async () => {
  const h = await fetch(BASE + "/health").catch(() => null);
  if (!h) throw new Error(`server not reachable at ${BASE}`);
  await cleanup();
  expect(await labelled()).toEqual([]);
}, 60_000);

afterAll(cleanup, 60_000);

describe("auth and routing", () => {
  test("health is open", async () => {
    const r = await call("GET", "/health", undefined, null);
    expect(r.status).toBe(200);
    expect(r.text).toBe("ok");
  });

  test("missing key gives 401", async () => {
    expect((await call("POST", "/sandboxes", undefined, null)).status).toBe(401);
    expect((await call("POST", "/sandboxes/abc/exec", { cmd: "ls" }, null)).status).toBe(401);
    expect((await call("DELETE", "/sandboxes/abc", undefined, null)).status).toBe(401);
  });

  test("wrong key gives 401", async () => {
    expect((await call("POST", "/sandboxes", undefined, "nope")).status).toBe(401);
    expect((await call("POST", "/sandboxes/abc/exec", { cmd: "ls" }, "nope")).status).toBe(401);
    expect((await call("DELETE", "/sandboxes/abc", undefined, "nope")).status).toBe(401);
  });

  test("a keyless request creates no container", async () => {
    const before = (await labelled()).length;
    await call("POST", "/sandboxes", undefined, null);
    await call("POST", "/sandboxes", undefined, "nope");
    await Bun.sleep(1500); // a leaked create would have finished by now
    expect((await labelled()).length).toBe(before);
  });

  test("unknown routes give 404", async () => {
    expect((await call("GET", "/nothing-here")).status).toBe(404);
    expect((await call("GET", "/sandboxes")).status).toBe(404);
  });
});

describe("sandbox flow", () => {
  test("create, exec, validate, delete", async () => {
    const c = await call("POST", "/sandboxes");
    expect(c.status).toBe(201);
    const id: string = c.json.id;
    expect(id).toMatch(/^[a-z0-9-]{1,32}$/);

    const ok = await call("POST", `/sandboxes/${id}/exec`, { cmd: "echo hi", timeoutSec: 5 });
    expect(ok.status).toBe(200);
    expect(ok.json.reason).toBe("ok");
    expect(ok.json.stdout).toBe("hi\n");

    expect((await call("POST", `/sandboxes/${id}/exec`, {})).status).toBe(400);
    expect((await call("POST", `/sandboxes/${id}/exec`, { cmd: "" })).status).toBe(400);
    expect((await call("POST", `/sandboxes/${id}/exec`, { cmd: "x".repeat(10_001) })).status).toBe(400);
    expect((await call("POST", `/sandboxes/${id}/exec`, { cmd: "ls", timeoutSec: "abc" })).status).toBe(400);
    const raw = await fetch(`${BASE}/sandboxes/${id}/exec`, {
      method: "POST", headers: { "x-api-key": KEY! }, body: "not json",
    });
    expect(raw.status).toBe(400);

    expect((await call("POST", "/sandboxes/zzzz/exec", { cmd: "ls" })).status).toBe(404);

    expect((await call("DELETE", `/sandboxes/${id}`)).status).toBe(200);
    expect((await call("DELETE", `/sandboxes/${id}`)).status).toBe(404);
    expect((await call("POST", `/sandboxes/${id}/exec`, { cmd: "ls" })).status).toBe(404);
  }, 60_000);

  test("delete of an unknown id gives 404", async () => {
    expect((await call("DELETE", "/sandboxes/zzzz")).status).toBe(404);
  });

  test("8 simultaneous creates give 5 created and 3 rejected", async () => {
    const rs = await Promise.all(Array.from({ length: 8 }, () => call("POST", "/sandboxes")));
    const created = rs.filter((r) => r.status === 201);
    const rejected = rs.filter((r) => r.status === 429);
    expect(created.length).toBe(5);
    expect(rejected.length).toBe(3);
    expect((await labelled()).length).toBe(5);
    await Promise.all(created.map((r) => call("DELETE", `/sandboxes/${r.json.id}`)));
    expect(await labelled()).toEqual([]);
  }, 90_000);
});
