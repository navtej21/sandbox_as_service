import { createSandbox, destroySandbox, execCommand } from "../src/docker";


const id = "net1";
await createSandbox(id);
try {
  console.log(await execCommand(id, "wget -T 3 -qO- http://1.1.1.1 | head -c 100"));
} finally {
  await destroySandbox(id);
}