// A private Supabase on this computer for testing. It never touches the live project.
//
//   npm run db:local         start it (first run creates the tables and test data)
//   npm run db:local:reset   wipe it and load the test data again
//   npm run db:local:stop    stop it, keeping its data
//   npm run test:db          run the database tests against it
//   npm run dev:local        run the website against it instead of the live database
//
// Needs Docker Desktop and the Supabase CLI.
import { randomBytes } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { exposedPorts, startLoopbackDocker } from "./docker-loopback.mjs";

// Sign-ins that exist only in the local database.
const TEST_USERS = [
  { email: "webdev@example.com", role: "web_dev", name: "Test Web Dev" },
  { email: "owner@example.com", role: "owner", name: "Test Owner" },
  { email: "staff@example.com", role: "staff", name: "Test Staff" },
  { email: "member@example.com", role: null, name: "Test Member" },
];
// Made on this computer the first time; gitignored with every other .env file.
const PASSWORD_FILE = ".env.local-db";
const PROJECT = "BRAKMASRA";

const command = process.argv[2] ?? "start";

function testPassword() {
  const saved = existsSync(PASSWORD_FILE) ? /^LOCAL_TEST_PASSWORD=(\S+)$/m.exec(readFileSync(PASSWORD_FILE, "utf8"))?.[1] : undefined;
  if (saved) return saved;
  const password = `${randomBytes(15).toString("base64url")}-aA1!`;
  writeFileSync(PASSWORD_FILE, `# Password of the test accounts in the LOCAL database only.\nLOCAL_TEST_PASSWORD=${password}\n`, { mode: 0o600 });
  return password;
}

function run(args, options = {}) {
  return new Promise((resolve) => {
    const child = spawn(`supabase ${args}`, { shell: true, stdio: "inherit", ...options });
    child.on("error", () => resolve(1));
    child.on("exit", (code) => resolve(code ?? 1));
  });
}

async function supabase(args, options) {
  const code = await run(args, options);
  if (code === 0) return;
  console.error(`\n"supabase ${args}" failed. Check that Docker Desktop is running.`);
  process.exit(code);
}

/** Runs `work` with Docker set to publish ports on this computer only. */
async function onThisComputerOnly(work) {
  const docker = await startLoopbackDocker();
  try {
    return await work({ ...process.env, DOCKER_HOST: docker.dockerHost });
  } finally {
    docker.close();
  }
}

/** Ports of this project that other computers on the network could open. */
function openToTheNetwork() {
  const list = spawnSync("docker", ["ps", "-q", "--filter", `label=com.supabase.cli.project=${PROJECT}`], { encoding: "utf8" });
  const ids = list.stdout?.split(/\s+/).filter(Boolean) ?? [];
  if (list.status !== 0 || !ids.length) throw new Error("The local database containers could not be checked.");
  const details = spawnSync("docker", ["inspect", "-f", "{{json .NetworkSettings.Ports}}", ...ids], { encoding: "utf8" });
  if (details.status !== 0) throw new Error("The local database containers could not be checked.");
  return details.stdout.trim().split(/\r?\n/).flatMap((line) => exposedPorts(JSON.parse(line)));
}

/** After Docker Desktop opens, the saved containers need a moment before the CLI accepts them. */
async function start() {
  await onThisComputerOnly(async (env) => {
    let started = false;
    for (let attempt = 1; attempt <= 6 && !started; attempt += 1) {
      started = await run("start", { stdio: "ignore", env }) === 0;
      if (started) break;
      console.log("Waiting for the local database to wake up...");
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
    // Still failing: run it once more with its own messages showing.
    if (!started) await supabase("start", { env });

    // Containers made by an older version of this script, or by "supabase start", are open to the network.
    if (openToTheNetwork().length) {
      console.log("Restarting the local database so only this computer can reach it. Its data is kept.");
      await supabase("stop", { env });
      await supabase("start", { stdio: "ignore", env });
    }
  });
  requirePrivate();
}

function requirePrivate() {
  const open = openToTheNetwork();
  if (!open.length) return;
  console.error(`The local database is open to other computers on ${open.join(", ")}. Run: npm run db:local:stop`);
  process.exit(1);
}

/** Connection details of the local stack. Refuses anything that is not this computer. */
function connection() {
  const { stdout } = spawnSync("supabase status -o env", { shell: true, stdio: ["ignore", "pipe", "ignore"], encoding: "utf8" });
  const values = Object.fromEntries([...stdout.matchAll(/^([A-Z_0-9]+)="?([^"\r\n]*)"?/gm)].map((match) => [match[1], match[2]]));
  const url = values.API_URL;
  if (!url || !["127.0.0.1", "localhost"].includes(new URL(url).hostname)) {
    console.error("The local database address was not found, so nothing was started.");
    process.exit(1);
  }
  return {
    url,
    publishable: values.PUBLISHABLE_KEY || values.ANON_KEY,
    secret: values.SECRET_KEY || values.SERVICE_ROLE_KEY,
    database: values.DB_URL,
    studio: values.STUDIO_URL,
    mail: values.MAILPIT_URL || values.INBUCKET_URL,
  };
}

async function addTestUsers({ url, secret }) {
  const { auth } = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
  const password = testPassword();
  const { data, error: listError } = await auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (listError) throw listError;
  for (const { email, role, name } of TEST_USERS) {
    const existing = data.users.find((user) => user.email === email);
    // Older local databases still have the shared password this script used to print.
    const { error } = existing
      ? await auth.admin.updateUserById(existing.id, { password })
      : await auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { display_name: name },
        app_metadata: role ? { role } : {},
      });
    if (error) throw error;
  }
}

if (command === "stop") {
  await supabase("stop");
} else if (command === "start" || command === "reset") {
  console.log("Starting the local database. The first run downloads it, which takes several minutes.");
  await start();
  if (command === "reset") {
    // Resetting makes the database container again.
    await onThisComputerOnly((env) => supabase("db reset --local", { env }));
    requirePrivate();
  }
  const local = connection();
  await addTestUsers(local);
  console.log(`
Local test database is ready. The live one is not affected, and only this computer can open it.
  Tables      ${local.studio}
  Test inbox  ${local.mail}
  Sign in as  ${TEST_USERS.map((user) => user.email).join(", ")}
  Password    saved in ${PASSWORD_FILE}

Run the site against it with: npm run dev:local`);
  process.exit(0);
} else if (command === "dev" || command === "test") {
  await start();
  const local = connection();
  console.log(`\nUsing the LOCAL test database at ${local.url}\n`);
  // These win over .env and .env.local, which point at the live project.
  const child = spawn(command === "test" ? "npx vitest run --config vitest.db.config.mts" : "npx next dev -H localhost", {
    shell: true,
    stdio: "inherit",
    env: {
      ...process.env,
      SUPABASE_URL: local.url,
      SUPABASE_PUBLISHABLE_KEY: local.publishable,
      SUPABASE_SECRET_KEY: local.secret,
      SUPABASE_SERVICE_ROLE_KEY: local.secret,
      DATABASE_URL: local.database,
      NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
      // Local work never sends real email or reaches the real Stripe account.
      EMAIL_PROVIDER_API_KEY: "",
      STRIPE_SECRET_KEY: "",
      STRIPE_WEBHOOK_SECRET: "",
      // "none" is no event, so Control Room > Events decides, as on the live site.
      BRAKMASRA_EVENT_PREVIEW: "none",
    },
  });
  child.on("exit", (code) => process.exit(code ?? 0));
} else {
  console.error(`Unknown command "${command}". Use start, reset, stop, test or dev.`);
  process.exit(1);
}
