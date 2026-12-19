
const apikey=process.env.API_KEY;




import { createSandbox, destroySandbox, docker, execCommand } from "./docker";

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

async function execHandler(req: Request & { params: { id: string } }) {
  if (!isAuthed(req)) return err("invalid or missing api key", 401);
  const id = req.params.id;
  if (!sandboxes.has(id)) return err("sandbox not found", 404);

  let body: any;
  try {
    body = await req.json();
  } catch {
    return err("invalid json", 400);
  }

  const { cmd, timeoutSec } = body ?? {};
  if (typeof cmd !== "string" || cmd.length === 0 || cmd.length > 10000) {
    return err("cmd must be a non-empty string up to 10000 chars", 400);
  }
  if (timeoutSec !== undefined && !Number.isFinite(timeoutSec)) {
    return err("timeoutSec must be a number", 400);
  }

  const result = await execCommand(id, cmd, timeoutSec);
  return json(result);
}

async function deleteHandler(req:Request & {params:{id:string}}){
if (!isAuthed(req)) return err("invalid or missing api key", 401);
  const id = req.params.id;
  if (!sandboxes.has(id)) return err("sandbox not found", 404);


  try{
    await destroySandbox(id);
  }
  catch(msg){
    console.log("destroying failed",msg);
   return err("could not destroy sandbox", 500);
  }
  sandboxes.delete(id);
  return json({ok:true});

}


export async function destroyAllSandboxes() {
  const ls = await docker(["ps", "-aq", "--filter", "label=sandbox=1"]);
  if (ls.exitCode !== 0) throw new Error(`list failed: ${ls.stderr.trim()}`);
  const ids = ls.stdout.split("\n").map((s) => s.trim()).filter(Boolean);
  if (ids.length > 0) {
    const rm = await docker(["rm", "-f", ...ids]);
    if (rm.exitCode !== 0) throw new Error(`remove failed: ${rm.stderr.trim()}`);
  }
  return ids.length;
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
    "/sandboxes/:id/exec":{POST:execHandler},
    "/sandboxes/:id":{DELETE:deleteHandler}
  },
  fetch() {
    return err("not found", 404);
  },
});

console.log("listening on :3000");
const removed=await destroyAllSandboxes();
console.log("starting from scratch");

