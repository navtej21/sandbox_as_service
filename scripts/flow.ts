const key = process.env.API_KEY!;
const base = "http://localhost:3000";
const headers = { "x-api-key": key, "content-type": "application/json" };

async function call(method: string, path: string, body?: string) {
  const r = await fetch(base + path, { method, headers, body });
  return { status: r.status, body: await r.text() };
}

const created = await call("POST", "/sandboxes");
console.log("create", created);
const id = JSON.parse(created.body).id;

console.log("exec ok        ", await call("POST", `/sandboxes/${id}/exec`, JSON.stringify({ cmd: "echo hi" })));
console.log("exec bad json  ", await call("POST", `/sandboxes/${id}/exec`, "{not json"));
console.log("exec empty cmd ", await call("POST", `/sandboxes/${id}/exec`, JSON.stringify({ cmd: "" })));
console.log("exec unknown id", await call("POST", `/sandboxes/nope/exec`, JSON.stringify({ cmd: "echo hi" })));

console.log("delete        ", await call("DELETE", `/sandboxes/${id}`));
console.log("delete again  ", await call("DELETE", `/sandboxes/${id}`));
console.log("exec after del", await call("POST", `/sandboxes/${id}/exec`, JSON.stringify({ cmd: "echo hi" })));