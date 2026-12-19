import { createSandbox, execCommand } from "../src/docker";


await createSandbox("test1");

for (const cmd of [
  "echo hi",
  "whoami",
  "echo remembered > /tmp/note.txt",
  "cat /tmp/note.txt",
  "ls /nope",
]) {
  const r = await execCommand("test1",cmd);
  console.log(cmd, "=>", r);
}

