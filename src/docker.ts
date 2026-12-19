import { stdout } from "bun";
import { check } from "zod";

const ID_RE = /^[a-z0-9]{1,32}/;
export type Reason = "ok" | "failed" | "timeout" | "killed" | "output_limit";
const MAX_OUTPUT = 1_000_000;

async function readCapped(stream: ReadableStream<Uint8Array>, max: number, onOverflow: () => void) {
  const chunks: Uint8Array[] = [];
  let total = 0;
  let truncated = false;
  const reader = stream.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) {
      truncated = true;
      onOverflow();
      break;
    }
    chunks.push(value);
  }
  return { text: new TextDecoder().decode(Buffer.concat(chunks)), truncated };
}

export async function docker(args: string[]) {
  const p = Bun.spawn(["docker", ...args], { stdout: "pipe", stderr: "pipe" });
  const overflow = () => p.kill();
  const [out, err] = await Promise.all([
    readCapped(p.stdout, MAX_OUTPUT, overflow),
    readCapped(p.stderr, MAX_OUTPUT, overflow),
  ]);
  const exitCode = await p.exited;
  return {
    stdout: out.text,
    stderr: err.text,
    exitCode,
    truncated: out.truncated || err.truncated,
  };
}



export function checkId(id: string) {
  const flag = ID_RE.test(id);
  if (!flag) {
    throw new Error("invalid container id");
  }
}

export async function createSandbox(id: string) {
  checkId(id);
  const r = await docker([
    "run",
    "-d",
    "--init",
    "--name",
    `sbx-${id}`,
    "--label",
    "sandbox=1",
    "--network",
    "none",
    "--user",
    "1000:1000",
    "--read-only",
    "--tmpfs",
    "/tmp:rw,size=32m",
    "--tmpfs",
    "/work:rw,size=64m,uid=1000,gid=1000",
    "--memory",
    "256m",
    "--memory-swap",
    "256m",
    "--cpus",
    "0.5",
    "--pids-limit",
    "128",
    "alpine:3.20",
    "sleep",
    "86400",
  ]);
  if (r.exitCode !== 0) throw new Error(`create failed: ${r.stderr.trim()}`);
}

export async function execCommand(id: string, cmd: string, timeoutSec = 10) {
  checkId(id);
  const t = Number.isFinite(timeoutSec)
    ? Math.min(Math.max(Math.floor(timeoutSec), 1), 60)
    : 10;

  const start = Date.now();

  const r = await docker([
    "exec",
    "-w",
    "/work",
    `sbx-${id}`,
    "timeout",
    "-s",
    "KILL",
    String(t),
    "sh",
    "-c",
    cmd,
  ]);

  const ms = Date.now() - start;
  let reason: Reason;
  if(r.truncated){
    reason="output_limit";
  }
  else if (r.exitCode === 0) reason = "ok";
  else if ([124, 137, 143].includes(r.exitCode))
    reason = ms >= t * 900 ? "timeout" : "killed";
  else reason = "failed";
  return { ...r, ms, reason };
}



export async function destroySandbox(id: string) {
  checkId(id);
  const r = await docker(["rm", "-f", `sbx-${id}`]);
  if (r.exitCode !== 0) throw new Error(`destroy failed: ${r.stderr.trim()}`);
}
