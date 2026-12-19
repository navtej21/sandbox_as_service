import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { createSandbox, destroySandbox, execCommand } from "../src/docker";

const ID="limits-test";


beforeAll(async () => {
  try { await destroySandbox(ID); } catch {}   // remove a leftover from a crashed run
  await createSandbox(ID);
});

afterAll(async()=>{
    await destroySandbox(ID);
});

describe("sandbox limits", () => {
  test("normal command works", async () => {
    const r = await execCommand(ID, "echo hi");
    expect(r.reason).toBe("ok");
    expect(r.stdout).toBe("hi\n");
  });

  test("runs as non-root", async () => {
    const r = await execCommand(ID, "id -u");
    expect(r.stdout.trim()).toBe("1000");
  });

  test("has no network", async () => {
    const r = await execCommand(ID, "wget -T 2 -qO- http://1.1.1.1", 5);
    expect(r.exitCode).not.toBe(0);
    expect(r.stderr).toContain("unreachable");
  });

  test("root filesystem is read-only", async () => {
    const r = await execCommand(ID, "touch /usr/x");
    expect(r.exitCode).not.toBe(0);
    expect(r.stderr).toContain("Read-only");
  });

  test("disk is capped", async () => {
    const r = await execCommand(ID, "dd if=/dev/zero of=/work/big bs=1M count=100", 10);
    expect(r.reason).toBe("failed");
    expect(r.stderr).toContain("No space left");
  });

  test("times out long commands", async () => {
    const r = await execCommand(ID, "sleep 30", 2);
    expect(r.reason).toBe("timeout");
  }, 15_000);

  test("output is capped", async () => {
    const r = await execCommand(ID, "yes", 3);
    expect(r.reason).toBe("output_limit");
    expect(r.stdout.length).toBeLessThanOrEqual(1_000_000);
  }, 15_000);

  test("a memory hog is killed", async () => {
    const r = await execCommand(ID, "head -c 400000000 /dev/zero | sort > /dev/null", 30);
    expect(r.reason).toBe("killed");
  }, 60_000);

  // keep this one LAST: it fills the process table for a few seconds
  test("process count is capped", async () => {
    const r = await execCommand(
      ID,
      "for i in $(seq 1 300); do (sleep 3 >/dev/null 2>&1 &); done; echo finished",
      10
    );
    expect(r.stderr).toContain("can't fork");
  }, 20_000);
});