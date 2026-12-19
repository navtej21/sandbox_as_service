import { stdout } from "bun";
import { check } from "zod";



const ID_RE=/^[a-z0-9]{1,32}/;


export async function docker(args: string[]) {

    const p=Bun.spawn(["docker",...args],{stdout:"pipe",stderr:"pipe"});
    
  const [stdout, stderr] = await Promise.all([
    new Response(p.stdout).text(),
    new Response(p.stderr).text(),
  ]);
  const exitCode = await p.exited;
  return { stdout, stderr, exitCode };
}


export function checkId(id:string){
    const flag=ID_RE.test(id);
    if(!flag){
        throw new Error("invalid container id");
    }
}

export async function createSandbox(id: string) {
  checkId(id);
  const r = await docker([
    "run", "-d", "--init",
    "--name", `sbx-${id}`,
    "--label", "sandbox=1",
    "--network", "none",
    "--user", "1000:1000",
    "--read-only",
    "--tmpfs", "/tmp:rw,size=32m",
    "--tmpfs", "/work:rw,size=64m,uid=1000,gid=1000",
    "--memory", "256m",
    "--memory-swap", "256m",
    "--cpus", "0.5",
    "--pids-limit", "128",
    "alpine:3.20", "sleep", "86400",
  ]);
  if (r.exitCode !== 0) throw new Error(`create failed: ${r.stderr.trim()}`);
}

export async function execCommand(id: string, cmd: string, timeoutSec = 10) {
  checkId(id);
  const t = Number.isFinite(timeoutSec)
    ? Math.min(Math.max(Math.floor(timeoutSec), 1), 60)
    : 10;
  return docker([
    "exec", "-w", "/work", `sbx-${id}`,
    "timeout", "-s", "KILL", String(t),
    "sh", "-c", cmd,
  ]);
}


export async function destroySandbox(id: string) {
  checkId(id);
  const r = await docker(["rm", "-f", `sbx-${id}`]);
  if (r.exitCode !== 0) throw new Error(`destroy failed: ${r.stderr.trim()}`);
}