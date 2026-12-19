import { createSandbox,execCommand,destroySandbox } from "../src/docker";

const id="files1";
await createSandbox(id);

try {
  for (const cmd of [
    "touch /usr/x",
    "echo data > /work/f && cat /work/f",
    "touch /tmp/x && echo tmp-ok",
    "dd if=/dev/zero of=/work/big bs=1M count=100",
    "df -h /work",
  ]) {
    console.log(cmd, "=>", await execCommand(id, cmd));
  }
} finally {
  await destroySandbox(id);
}