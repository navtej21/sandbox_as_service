export const LIMITS = {
  image: "alpine:3.20",
  memory: "256m",
  cpus: "0.5",
  pids: "128",
  tmpSize: "32m",
  workSize: "64m",
  maxOutput: 1_000_000,
  maxTimeoutSec: 60,
};

export type Reason = "ok" | "failed" | "timeout" | "killed" | "output_limit";

// read a stream in chunks and stop keeping data once we pass the cap
async function readCapped(
  stream: ReadableStream<Uint8Array>,
  max: number,
  onOverflow: () => void
) {
  const chunks: Uint8Array[] = [];
  let size = 0;
  let overflow = false;
  const reader = stream.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (overflow) continue;
    size += value.length;
    if (size > max) {
      const keep = value.length - (size - max);
      chunks.push(value.slice(0, Math.max(0, keep)));
      overflow = true;
      onOverflow();
    } else {
      chunks.push(value);
    }
  }
  return { text: Buffer.concat(chunks).toString("utf8"), truncated: overflow };
}

async function docker(args: string[]) {
  const p = Bun.spawn(["docker", ...args], { stdout: "pipe", stderr: "pipe" });
  const kill = () => p.kill();
  const [out, err, exitCode] = await Promise.all([
    readCapped(p.stdout, LIMITS.maxOutput, kill),
    readCapped(p.stderr, LIMITS.maxOutput, kill),
    p.exited,
  ]);
  return {
    stdout: out.text,
    stderr: err.text,
    exitCode,
    truncated: out.truncated || err.truncated,
  };
}

function checkId(id: string) {
  if (!/^[a-z0-9-]{1,32}$/.test(id)) throw new Error("invalid sandbox id");
}

export async function createSandbox(id: string) {
  checkId(id);
  const r = await docker([
    "run", "-d",
    "--name", `sbx-${id}`,
    "--init", // PID 1 reaps orphans; otherwise zombies leak pid slots
    "--label", "sandbox=1",
    "--network", "none",
    "--memory", LIMITS.memory,
    "--memory-swap", LIMITS.memory,
    "--cpus", LIMITS.cpus,
    "--pids-limit", LIMITS.pids,
    "--user", "1000:1000",
    "--read-only",
    "--tmpfs", `/tmp:rw,size=${LIMITS.tmpSize}`,
    "--tmpfs", `/work:rw,size=${LIMITS.workSize},uid=1000,gid=1000`,
    LIMITS.image,
    "sleep", "86400",
  ]);
  if (r.exitCode !== 0) throw new Error(`create failed: ${r.stderr.trim()}`);
}

export async function execInSandbox(id: string, cmd: string, timeoutSec = 10) {
  checkId(id);
  const t = Math.min(Math.max(1, Math.floor(timeoutSec)), LIMITS.maxTimeoutSec);
  const start = Date.now();
  const r = await docker([
    "exec", "-w", "/work", `sbx-${id}`,
    "timeout", "-s", "KILL", String(t),
    "sh", "-c", cmd,
  ]);
  const ms = Date.now() - start;

  let reason: Reason;
  if (r.truncated) reason = "output_limit";
  else if (r.exitCode === 0) reason = "ok";
  else if ([124, 137, 143].includes(r.exitCode)) {
    reason = ms >= t * 900 ? "timeout" : "killed";
  } else reason = "failed";

  return { reason, exitCode: r.exitCode, stdout: r.stdout, stderr: r.stderr, ms };
}

export async function destroySandbox(id: string) {
  checkId(id);
  await docker(["rm", "-f", `sbx-${id}`]);
}

// remove every container we labelled sandbox=1 (and nothing else); returns how many
export async function destroyAllSandboxes() {
  const ls = await docker(["ps", "-aq", "--filter", "label=sandbox=1"]);
  if (ls.exitCode !== 0) throw new Error(`list failed: ${ls.stderr.trim()}`);
  const ids = ls.stdout.split(/\s+/).filter((s) => /^[0-9a-f]{12,64}$/.test(s));
  if (ids.length === 0) return 0;
  const rm = await docker(["rm", "-f", ...ids]);
  if (rm.exitCode !== 0) throw new Error(`remove failed: ${rm.stderr.trim()}`);
  return ids.length;
}
