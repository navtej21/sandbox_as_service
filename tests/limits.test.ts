// Run with the API server STOPPED: these tests call destroyAllSandboxes(),
// which removes every container labelled sandbox=1.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { LIMITS, createSandbox, destroyAllSandboxes, destroySandbox, execInSandbox } from "../src/docker";

const ID = "lim-test";

async function labelled() {
  const p = Bun.spawn(["docker", "ps", "-aq", "--filter", "label=sandbox=1"], { stdout: "pipe", stderr: "pipe" });
  const out = await new Response(p.stdout).text();
  await p.exited;
  return out.split(/\s+/).filter(Boolean);
}

beforeAll(async () => {
  await destroyAllSandboxes();
  await createSandbox(ID);
}, 60_000);

afterAll(async () => {
  await destroyAllSandboxes();
});

describe("sandbox limits", () => {
  test("normal command works", async () => {
    const r = await execInSandbox(ID, "echo hi");
    expect(r.reason).toBe("ok");
    expect(r.exitCode).toBe(0);
    expect(r.stdout).toBe("hi\n");
  });

  test("runs as non-root", async () => {
    const r = await execInSandbox(ID, "id -u");
    expect(r.stdout.trim()).toBe("1000");
  });

  test("has no network", async () => {
    const ifaces = await execInSandbox(ID, "ls /sys/class/net");
    expect(ifaces.stdout.trim()).toBe("lo");
    const r = await execInSandbox(ID, "wget -T 2 -q -O- http://1.1.1.1/", 10);
    expect(r.reason).toBe("failed");
    expect(r.exitCode).not.toBe(0);
  });

  test("times out long commands", async () => {
    const r = await execInSandbox(ID, "sleep 30", 2);
    expect(r.reason).toBe("timeout");
    expect(r.ms).toBeLessThan(10_000);
  }, 20_000);

  test("disk is capped", async () => {
    const r = await execInSandbox(ID, "dd if=/dev/zero of=/work/big bs=1M count=200", 20);
    expect(r.reason).toBe("failed");
    expect(r.stderr).toContain("No space left");
    const size = await execInSandbox(ID, "stat -c %s /work/big");
    expect(Number(size.stdout.trim())).toBeLessThanOrEqual(64 * 1024 * 1024);
    await execInSandbox(ID, "rm -f /work/big");
  }, 30_000);

  test("root filesystem is read-only", async () => {
    const bad = await execInSandbox(ID, "touch /etc/nope");
    expect(bad.reason).toBe("failed");
    expect(bad.stderr.toLowerCase()).toContain("read-only");
    const ok = await execInSandbox(ID, "touch /tmp/ok && touch /work/ok");
    expect(ok.reason).toBe("ok");
  });

  test("process count is capped", async () => {
    // try to start 300 background sleeps; the pids limit (128) must stop some
    const r = await execInSandbox(ID, "for i in $(seq 1 300); do sleep 3 & done 2>&1; wait; echo done", 20);
    expect(r.stdout + r.stderr).toMatch(/fork|Resource temporarily unavailable/i);
  }, 30_000);

  test("memory is capped", async () => {
    const lim = await execInSandbox(ID, "cat /sys/fs/cgroup/memory.max 2>/dev/null || cat /sys/fs/cgroup/memory/memory.limit_in_bytes", 5);
    expect(Number(lim.stdout.trim())).toBe(256 * 1024 * 1024);
  }, 30_000);

  test("a memory hog does not succeed", async () => {
    const r = await execInSandbox(ID, "head -c 400000000 /dev/zero | sort > /dev/null", 20);
    expect(r.reason).not.toBe("ok");
  }, 20_000);

  test("output is capped", async () => {
    const r = await execInSandbox(ID, "head -c 5000000 /dev/zero | tr '\\0' a", 20);
    expect(r.reason).toBe("output_limit");
    expect(r.stdout.length).toBeLessThanOrEqual(LIMITS.maxOutput);
  }, 30_000);
});

describe("destroyAllSandboxes", () => {
  test("removes every labelled container and returns the count", async () => {
    await createSandbox("lim-extra");
    const before = (await labelled()).length;
    expect(before).toBeGreaterThanOrEqual(2);
    const n = await destroyAllSandboxes();
    expect(n).toBe(before);
    expect(await labelled()).toEqual([]);
    expect(await destroyAllSandboxes()).toBe(0);
  }, 30_000);

  test("destroySandbox rejects bad ids", async () => {
    await expect(destroySandbox("../etc")).rejects.toThrow("invalid sandbox id");
  });
});
