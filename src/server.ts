import { createSandbox, destroySandbox, execInSandbox } from "./docker";
const API_KEY = process.env.API_KEY;
if (!API_KEY) {
  console.error("API_KEY is not set or is empty; refusing to start");
  process.exit(1);
}

export function json(data: unknown, status = 200) {
  return Response.json(data, { status: status });
}

export function err(status: number, message: string) {
  return Response.json({ status: status, message: message }, { status: status });
}

function isAuthed(req: Request) {
  return req.headers.get("x-api-key") === API_KEY;
}

export function createHandlerWithCheck(req: Request) {
  if (!isAuthed(req)) {
    return err(401, "invalid or missing api key");
  }
  return createHandler();
}

const MAX_SANDBOXES = 5;
const sandboxes = new Map<string, { createdAt: number }>();

async function createHandler() {
  if (sandboxes.size >= MAX_SANDBOXES) return err(429, "sandbox limit reached");
  const id = crypto.randomUUID().slice(0, 8);
  sandboxes.set(id, { createdAt: Date.now() }); // reserve the slot BEFORE awaiting
  try {
    await createSandbox(id);
  } catch {
    sandboxes.delete(id);
    return err(500, "could not create sandbox");
  }
  return json({ id }, 201);
}

async function execHandler(req: any) {
  const id: string = req.params.id;

  if (!sandboxes.has(id)) {
    return err(404, "sandbox not found");
  }

  let body: any;

  try {
    body = await req.json();
  } catch {
    return err(400, "body must be JSON");
  }

  if (
    typeof body?.cmd !== "string" ||
    body.cmd.length === 0 ||
    body.cmd.length > 10_000
  ) {
    return err(400, "cmd must be a non-empty string up to 10000 characters");
  }

  const timeout = body.timeoutSec === undefined ? 10 : Number(body.timeoutSec);
  if (!Number.isFinite(timeout)) return err(400, "timeoutSec must be a number");

  const result = await execInSandbox(id, body.cmd, timeout);
  return json(result);
}

export function execHandlerWithCheck(req: any) {
  if (!isAuthed(req)) {
    return err(401, "invalid or missing api key");
  }
  return execHandler(req);
}

async function deleteHandler(req: any) {
  const id: string = req.params.id;
  if (!sandboxes.has(id)) {
    return err(404, "sandbox not found");
  }
  await destroySandbox(id);
  sandboxes.delete(id);
  return json({ ok: true });
}

export function deleteHandlerWithCheck(req: any) {
  if (!isAuthed(req)) {
    return err(401, "invalid or missing api key");
  }
  return deleteHandler(req);
}

Bun.serve({
  port: 3000,
  routes: {
  "/health": () => new Response("ok"),
  "/sandboxes": { POST: createHandlerWithCheck },
  "/sandboxes/:id": { DELETE: deleteHandlerWithCheck },
  "/sandboxes/:id/exec": { POST: execHandlerWithCheck },
},
  fetch() {
    return err(404, "not found");
  },
  error(e) {
    console.error(e);
    return err(500, "internal error");
  },
});
