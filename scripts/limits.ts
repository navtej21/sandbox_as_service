import { createSandbox, destroySandbox, execCommand } from "../src/docker";


const id = "limits1";
await createSandbox(id);
try {
  for (const cmd of [
    "head -c 400000000 /dev/zero | sort > /dev/null",
    "for i in $(seq 1 300); do (sleep 20 >/dev/null 2>&1 &); done; echo finished",
    "ps | wc -l",
  ]) {
    console.log(cmd, "=>", await execCommand(id, cmd));
  }
} finally {
  await destroySandbox(id);
}