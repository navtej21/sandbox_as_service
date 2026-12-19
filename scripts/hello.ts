import { docker } from "../src/docker";

const r = await docker(["run", "--rm", "alpine:3.20", "echo", "hello from a container"]);
console.log(r);