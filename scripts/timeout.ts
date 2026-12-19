import { createSandbox, destroySandbox, execCommand } from "../src/docker";

const id = "time1";
await createSandbox(id);
try {
  for (const [cmd, t] of [["pwd", 5], ["echo quick", 5], ["sleep 30", 3]] as const) {
    const start = Date.now();
    const r = await execCommand(id, cmd, t);
    console.log(cmd, "=>", r, `${Date.now() - start} ms`);
  }
} finally {
  await destroySandbox(id);
}