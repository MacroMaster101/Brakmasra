// The Supabase CLI always publishes its ports on every network interface, so
// anyone on the same Wi-Fi could open the local test database. Docker Desktop
// has no per-project setting for this. This runs a command through a private
// pipe to Docker that changes one thing: each port is published on 127.0.0.1.
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

const LOOPBACK = "127.0.0.1";

/** Every published port in a container request, moved to this computer only. */
export function loopbackPorts(body) {
  for (const bindings of Object.values(body?.HostConfig?.PortBindings ?? {})) {
    for (const binding of bindings ?? []) binding.HostIp = LOOPBACK;
  }
  return body;
}

/** Published ports that other computers could reach. `ports` is Docker's NetworkSettings.Ports. */
export function exposedPorts(ports) {
  return Object.values(ports ?? {}).flatMap((bindings) => (bindings ?? [])
    .filter(({ HostIp }) => HostIp !== LOOPBACK && HostIp !== "::1")
    .map(({ HostIp, HostPort }) => `${HostIp || "0.0.0.0"}:${HostPort}`));
}

/** Docker's own pipe or socket, as the docker command would use it. */
function dockerSocket() {
  const host = process.env.DOCKER_HOST
    || spawnSync("docker", ["context", "inspect", "-f", "{{.Endpoints.docker.Host}}"], { encoding: "utf8" }).stdout?.trim();
  if (host?.startsWith("npipe://")) return host.slice("npipe://".length).replace(/\//g, "\\");
  if (host?.startsWith("unix://")) return host.slice("unix://".length);
  throw new Error("The local database needs Docker running on this computer.");
}

/** Starts the filter and returns the DOCKER_HOST to use with it. */
export async function startLoopbackDocker() {
  const socketPath = dockerSocket();
  const name = `brakmasra-docker-${randomBytes(8).toString("hex")}`;
  const windows = process.platform === "win32";
  const listenPath = windows ? `\\\\.\\pipe\\${name}` : join(tmpdir(), `${name}.sock`);

  const server = http.createServer((request, response) => {
    const forward = (body) => {
      const headers = { ...request.headers };
      if (body) {
        delete headers["transfer-encoding"];
        headers["content-length"] = String(body.length);
      }
      const upstream = http.request({ socketPath, method: request.method, path: request.url, headers }, (answer) => {
        response.writeHead(answer.statusCode, answer.headers);
        // Docker streams logs and events; pass the headers on before any data arrives.
        response.flushHeaders();
        answer.pipe(response);
      });
      upstream.on("error", () => response.destroy());
      response.on("close", () => upstream.destroy());
      if (body) upstream.end(body);
      else request.pipe(upstream);
    };

    if (request.method !== "POST" || !/\/containers\/create(\?|$)/.test(request.url)) return forward();
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => {
      try {
        forward(Buffer.from(JSON.stringify(loopbackPorts(JSON.parse(Buffer.concat(chunks).toString("utf8"))))));
      } catch {
        // Never create a container this could not check.
        response.writeHead(400, { "content-type": "application/json" });
        response.end(JSON.stringify({ message: "The container request could not be read." }));
      }
    });
  });

  // `docker exec` and `attach` turn the request into a raw two-way stream.
  server.on("upgrade", (request, client, head) => {
    const upstream = http.request({ socketPath, method: request.method, path: request.url, headers: request.headers });
    const relay = (answer, socket, rest) => {
      const lines = [`HTTP/1.1 ${answer.statusCode} ${answer.statusMessage}`];
      for (let index = 0; index < answer.rawHeaders.length; index += 2) lines.push(`${answer.rawHeaders[index]}: ${answer.rawHeaders[index + 1]}`);
      client.write(`${lines.join("\r\n")}\r\n\r\n`);
      if (rest?.length) client.write(rest);
      socket.pipe(client).pipe(socket);
      socket.on("error", () => client.destroy());
      client.on("error", () => socket.destroy());
    };
    upstream.on("upgrade", relay);
    upstream.on("response", (answer) => relay(answer, answer.socket));
    upstream.on("error", () => client.destroy());
    if (head?.length) upstream.write(head);
    // exec and attach carry their options in a short JSON body.
    const length = Number(request.headers["content-length"] || 0);
    let sent = head?.length ?? 0;
    if (sent >= length) return upstream.end();
    client.on("data", function body(chunk) {
      sent += chunk.length;
      upstream.write(chunk);
      if (sent >= length) {
        client.off("data", body);
        client.pause();
        upstream.end();
      }
    });
  });

  await new Promise((resolve, reject) => server.once("error", reject).listen(listenPath, resolve));
  return {
    dockerHost: windows ? `npipe:////./pipe/${name}` : `unix://${listenPath}`,
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}
