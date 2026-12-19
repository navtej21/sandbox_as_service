import { createSandbox, destroySandbox, execCommand } from "../src/docker";


const id = "user1";
await createSandbox(id);
try {
  for (const cmd of ["id", "touch /x", "touch /tmp/x && echo ok"]) {
    console.log(cmd, "=>", await execCommand(id, cmd));
  }
} finally {
  await destroySandbox(id);
}