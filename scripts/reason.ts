import { createSandbox, destroySandbox, execCommand } from "../src/docker";


const id = "reason1";
await createSandbox(id);
try {
  for (const [cmd, t] of [
    ["echo hi", 5],
    ["exit 3", 5],
    ["sleep 30", 3],
    ["head -c 400000000 /dev/zero | sort > /dev/null", 20],
  ] as const) {
    const r = await execCommand(id, cmd, t);
    console.log(cmd, "=>", r.reason, r.exitCode, `${r.ms} ms`);
  }
} finally {
  await destroySandbox(id);
}