const key = process.env.API_KEY!;

const results = await Promise.all(
  Array.from({ length: 8 }, () =>
    fetch("http://localhost:3000/sandboxes", {
      method: "POST",
      headers: { "x-api-key": key },
    }).then((r) => r.status)
  )
);

console.log(results);
console.log("created:", results.filter((s) => s === 201).length);
console.log("rejected:", results.filter((s) => s === 429).length);