export async function docker(args: string[]) {

    const p=Bun.spawn(["docker",...args],{stdout:"pipe",stderr:"pipe"});
    
  const [stdout, stderr] = await Promise.all([
    new Response(p.stdout).text(),
    new Response(p.stderr).text(),
  ]);
  const exitCode = await p.exited;
  return { stdout, stderr, exitCode };
}