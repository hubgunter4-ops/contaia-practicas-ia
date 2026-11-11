import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import http from "node:http";
import path from "node:path";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let serverProcess;
let serverPort;
let serverOutput = "";

async function reservePort() {
  const probe = createServer();
  await new Promise((resolve, reject) => {
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", resolve);
  });
  const port = probe.address().port;
  await new Promise((resolve, reject) => probe.close((error) => error ? reject(error) : resolve()));
  return port;
}

function request(pathname) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: "127.0.0.1", port: serverPort, path: pathname, method: "GET" }, (response) => {
      response.resume();
      response.once("end", () => resolve(response.statusCode));
    });
    req.once("error", reject);
    req.end();
  });
}

async function waitForServer() {
  const deadline = Date.now() + 10_000;
  let lastError;
  while (Date.now() < deadline) {
    if (serverProcess.exitCode !== null) {
      throw new Error(`Static test server exited (${serverProcess.exitCode}): ${serverOutput}`);
    }
    try {
      if (await request("/src/auth/client.js") === 200) return;
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`Static test server did not become ready: ${lastError || serverOutput}`);
}

before(async () => {
  serverPort = await reservePort();
  serverProcess = spawn(process.execPath, [path.join(projectRoot, "server.js")], {
    cwd: projectRoot,
    env: { ...process.env, PORT: String(serverPort) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  serverProcess.stdout.setEncoding("utf8").on("data", (chunk) => { serverOutput += chunk; });
  serverProcess.stderr.setEncoding("utf8").on("data", (chunk) => { serverOutput += chunk; });
  await waitForServer();
});

after(async () => {
  if (!serverProcess || serverProcess.exitCode !== null) return;
  const exited = once(serverProcess, "exit");
  serverProcess.kill("SIGTERM");
  const exitTimeout = new Promise((resolve) => setTimeout(resolve, 3_000, null));
  if (await Promise.race([exited, exitTimeout]) === null) serverProcess.kill("SIGKILL");
});

test("static /src and /data routes remain inside their allowed roots", async (t) => {
  const cases = [
    { name: "serves a source module", path: "/src/auth/client.js", status: 200 },
    { name: "serves the fictional sample CSV", path: "/data/transacciones-ficticias.csv", status: 200 },
    { name: "serves the public privacy route", path: "/privacidad", status: 200 },
    { name: "serves the public help route", path: "/ayuda", status: 200 },
    { name: "serves the brand logo video", path: "/brand/contaia-logo.mp4", status: 200 },
    { name: "serves the brand logo poster", path: "/brand/contaia-logo.webp", status: 200 },
    { name: "serves the brand logo GIF", path: "/brand/contaia-logo.gif", status: 200 },
    { name: "serves the brand logo still", path: "/brand/contaia-logo.png", status: 200 },
    { name: "serves the Nora mascot video", path: "/brand/nora-idle-3s.mp4", status: 200 },
    { name: "serves the CFDI icon video", path: "/brand/cfdi-icon.mp4", status: 200 },
    { name: "serves the CFDI icon poster", path: "/brand/cfdi-icon.webp", status: 200 },
    { name: "serves the Asistente icon image", path: "/brand/asistente-icon.jpg", status: 200 },
    { name: "serves the Asistente icon video", path: "/brand/asistente-icon.mp4", status: 200 },
    { name: "serves the Asistente icon poster", path: "/brand/asistente-icon.webp", status: 200 },
    { name: "serves the Asistente icon GIF", path: "/brand/asistente-icon.gif", status: 200 },
    { name: "serves the Asistente intro video", path: "/brand/asistente-video.mp4", status: 200 },
    { name: "serves the Asistente intro poster", path: "/brand/asistente-video.webp", status: 200 },
    { name: "serves the Conciliación icon image", path: "/brand/conciliacion-icon.jpg", status: 200 },
    { name: "serves the Pólizas icon image", path: "/brand/polizas-icon.jpg", status: 200 },
    { name: "serves the Libro diario icon image", path: "/brand/libro-diario-icon.jpg", status: 200 },
    { name: "serves the Libro diario icon video", path: "/brand/libro-diario-icon.mp4", status: 200 },
    { name: "serves the Libro diario icon poster", path: "/brand/libro-diario-icon.webp", status: 200 },
    { name: "serves the Libro diario icon GIF", path: "/brand/libro-diario-icon.gif", status: 200 },
    { name: "serves the DIOT icon image", path: "/brand/diot-icon.jpg", status: 200 },
    { name: "serves the DIOT icon video", path: "/brand/diot-icon.mp4", status: 200 },
    { name: "serves the DIOT icon poster", path: "/brand/diot-icon.webp", status: 200 },
    { name: "serves the DIOT icon GIF", path: "/brand/diot-icon.gif", status: 200 },
    { name: "serves the Conciliación icon video", path: "/brand/conciliacion-icon.mp4", status: 200 },
    { name: "serves the Conciliación icon poster", path: "/brand/conciliacion-icon.webp", status: 200 },
    { name: "serves the Conciliación icon GIF", path: "/brand/conciliacion-icon.gif", status: 200 },
    { name: "serves the Pólizas icon video", path: "/brand/polizas-icon.mp4", status: 200 },
    { name: "serves the Pólizas icon poster", path: "/brand/polizas-icon.webp", status: 200 },
    { name: "serves the Pólizas icon GIF", path: "/brand/polizas-icon.gif", status: 200 },
    { name: "serves the Papeles icon video", path: "/brand/papeles-icon.mp4", status: 200 },
    { name: "serves the Papeles icon poster", path: "/brand/papeles-icon.webp", status: 200 },
    { name: "serves the Papeles icon GIF", path: "/brand/papeles-icon.gif", status: 200 },
    { name: "serves the Nómina icon video", path: "/brand/nomina-icon.mp4", status: 200 },
    { name: "serves the Nómina icon poster", path: "/brand/nomina-icon.webp", status: 200 },
    { name: "serves the Nómina icon GIF", path: "/brand/nomina-icon.gif", status: 200 },
    { name: "serves the Monitor icon video", path: "/brand/monitor-icon.mp4", status: 200 },
    { name: "serves the Monitor icon poster", path: "/brand/monitor-icon.webp", status: 200 },
    { name: "serves the Monitor icon GIF", path: "/brand/monitor-icon.gif", status: 200 },
    { name: "serves the landing background video", path: "/brand/landing-bg.mp4", status: 200 },
    { name: "serves the landing background poster", path: "/brand/landing-bg.webp", status: 200 },
    { name: "serves the Nora redesign still", path: "/brand/nora-redesign.webp", status: 200 },
    { name: "serves the Nora idle still", path: "/assets/nora/nora-idle.webp", status: 200 },
    { name: "blocks traversal from brand to package.json", path: "/brand/%2e%2e%2fpackage.json", status: 404 },
    { name: "blocks encoded traversal from src to package.json", path: "/src/%2e%2e%2fpackage.json", status: 404 },
    { name: "blocks encoded traversal from data to package.json", path: "/data/%2e%2e%2fpackage.json", status: 404 },
    { name: "blocks traversal from src into data", path: "/src/%2e%2e%2fdata/transacciones-ficticias.csv", status: 404 },
    { name: "blocks traversal from data into src", path: "/data/%2e%2e%2fsrc/auth/client.js", status: 404 },
    { name: "blocks double-encoded traversal", path: "/src/%252e%252e%252fpackage.json", status: 404 },
    { name: "rejects malformed percent-encoding", path: "/src/%E0%A4%A", status: 404 },
  ];

  for (const scenario of cases) {
    await t.test(scenario.name, async () => {
      assert.equal(await request(scenario.path), scenario.status);
    });
  }
});
