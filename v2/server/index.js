const http = require("node:http");

const PORT = Number(process.env.PORT) || 3000;

const server = http.createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ ok: true, app: "HOME POKER", version: "2.0.0" }));
    return;
  }

  res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
  res.end("HOME POKER v2 — server foundation is running.");
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`HOME POKER v2 listening on port ${PORT}`);
});
