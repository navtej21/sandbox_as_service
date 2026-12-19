import { createSandbox, destroySandbox, execCommand } from "../src/docker";

const id = "out1";
await createSandbox(id);
try {
  for (const [cmd, t] of [["echo small", 5], ["yes", 5]] as const) {
    const r = await execCommand(id, cmd, t);
    console.log(cmd, "=>", r.reason, r.exitCode, "stdout bytes:", r.stdout.length, `${r.ms} ms`);
  }
} finally {
  await destroySandbox(id);
}