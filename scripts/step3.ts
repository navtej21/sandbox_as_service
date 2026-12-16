const BASE = "http://localhost:3000";
const KEY = process.env.API_KEY!;

async function call(method: string, path: string, body?: unknown, key: string | null = KEY) {
  const res = await fetch(BASE + path, {
    method,
    headers: { ...(key ? { "x-api-key": key } : {}), "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text.slice(0, 160) };
}

console.log("health     ", await call("GET", "/health", undefined, null));
console.log("no key     ", await call("POST", "/sandboxes", undefined, null));
console.log("wrong key  ", await call("POST", "/sandboxes", undefined, "nope"));

const results = await Promise.all(Array.from({ length: 8 }, () => call("POST", "/sandboxes")));
const created = results.filter((r) => r.status === 201).map((r) => JSON.parse(r.body).id as string);
console.log("created:", created.length, "rejected:", results.filter((r) => r.status === 429).length);

const id = created[0];
console.log("exec ok    ", await call("POST", `/sandboxes/${id}/exec`, { cmd: "echo hi", timeoutSec: 5 }));
console.log("exec slow  ", await call("POST", `/sandboxes/${id}/exec`, { cmd: "sleep 30", timeoutSec: 2 }));
console.log("exec no cmd", await call("POST", `/sandboxes/${id}/exec`, {}));
console.log("exec bad t ", await call("POST", `/sandboxes/${id}/exec`, { cmd: "ls", timeoutSec: "abc" }));
console.log("exec bad id", await call("POST", "/sandboxes/zzzz/exec", { cmd: "ls" }));

for (const c of created) console.log("delete", c, (await call("DELETE", `/sandboxes/${c}`)).status);
console.log("delete again", (await call("DELETE", `/sandboxes/${created[0]}`)).status);