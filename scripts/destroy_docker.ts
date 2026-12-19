import { createSandbox, destroySandbox, execCommand } from "../src/docker";


const id = "demo1";
await createSandbox(id);
try {
  console.log(await execCommand(id, "echo hello && uname -a"));
  console.log(await execCommand(id, "exit 3"));
} finally {
  await destroySandbox(id);
  console.log("destroyed");
}