
const apikey=process.env.API_KEY;




import { createSandbox } from "./docker";

const MAX_SANDBOXES = 5;
const sandboxes = new Map<string, { createdAt: number }>();

async function createHandler(req: Request) {
  if (!isAuthed(req)) return err("invalid or missing api key", 401);
  if (sandboxes.size >= MAX_SANDBOXES) return err("too many sandboxes", 429);

  const id = crypto.randomUUID().slice(0, 8);
  sandboxes.set(id, { createdAt: Date.now() });   // reserve the slot BEFORE awaiting
  try {
    await createSandbox(id);
  } catch (e) {
    sandboxes.delete(id);                          // give the slot back on failure
    console.error("create failed", e);
    return err("could not create sandbox", 500);
  }
  return json({ id }, 201);
}




function json(data: unknown, status = 200) {
  return Response.json(data, { status });
}
function err(message: string, status: number) {
  return json({ error: message }, status);
}
function isAuthed(req: Request) {
  return req.headers.get("x-api-key") === apikey;
}

Bun.serve({
  port: 3000,
  routes: {
    "/health": () => new Response("ok"),
    "/ping": (req) => {
      if (!isAuthed(req)) return err("invalid or missing api key", 401);
      return json({ ok: true });
    },
    "/sandboxes":{POST:createHandler},
  },
  fetch() {
    return err("not found", 404);
  },
});

console.log("listening on :3000");

