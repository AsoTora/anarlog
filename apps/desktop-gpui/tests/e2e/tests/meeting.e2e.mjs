import { test } from "@e2e-dev/desktop";
import { expect } from "e2e";
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdir, readdir, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const directory = process.env.ANARLOG_E2E_DIR;
const appPath = process.env.ANARLOG_APP_PATH;
const ollamaUrl = process.env.ANARLOG_E2E_OLLAMA_URL;
const ollamaModel = process.env.ANARLOG_E2E_OLLAMA_MODEL;
const fixtureTitle = "Desktop export check";
const spokenText =
  "We will ship on Friday. The team reviewed the plan and agreed to test the release on a separate machine before publishing it. The next step is to confirm the export and check that all decisions appear in the meeting notes.";
const summary = "Release planned for Friday";

function profilePid() {
  const executable = join(appPath, "Contents", "MacOS", "anarlog");
  const profile = join(directory, "profile");
  const processes = execFileSync("/bin/ps", ["-axo", "pid=,command="], {
    encoding: "utf8",
  });
  const matches = processes
    .split("\n")
    .map((line) => line.match(/^\s*(\d+)\s+(.+)$/))
    .filter(
      (match) =>
        match?.[2].startsWith(`${executable} `) &&
        match[2].includes(`--profile ${profile}`),
    );
  assert.equal(
    matches.length,
    1,
    "Expected one Anarlog process for the isolated profile",
  );
  return matches[0][1];
}

function monitorSockets(label, summaryServer) {
  const pid = profilePid();
  const rows = new Set();
  let header;
  let sampleError;
  const sample = () => {
    try {
      const output = execFileSync(
        "/usr/sbin/lsof",
        ["-a", "-i", "-P", "-n", "-p", pid],
        {
          encoding: "utf8",
          stdio: ["ignore", "pipe", "pipe"],
        },
      );
      const [columns, ...sockets] = output.trimEnd().split("\n");
      if (columns) header = columns;
      for (const socket of sockets) rows.add(socket);
    } catch (error) {
      if (error.status !== 1 || error.stdout || error.stderr)
        sampleError = error;
    }
  };
  sample();
  const timer = setInterval(sample, 150);
  return () => {
    clearInterval(timer);
    sample();
    if (sampleError) throw sampleError;
    console.log(`${label} — lsof -a -i -P -n -p ${pid}`);
    console.log(header ? [header, ...rows].join("\n") : "No internet sockets.");
    if (!summaryServer) {
      assert.equal(rows.size, 0, "Recording opened an internet socket");
      return;
    }
    assert.ok(rows.size > 0, "The summary server connection was not observed");
    for (const row of rows) {
      const connection = row.match(/\bTCP\s+(\S+)/)?.[1];
      const [source, destination] = connection?.split("->") ?? [];
      assert.match(source ?? "", /^(127\.0\.0\.1|\[::1\]):\d+$/);
      assert.equal(destination, summaryServer.host);
    }
  };
}

function quoted(value) {
  return `'${value.replaceAll("'", "''")}'`;
}

function seedProfile(settings, statements = "") {
  const values = Object.entries({ onboarding_needed: false, ...settings });
  const rows = values.map(
    ([key, value]) => `(${quoted(key)}, ${quoted(JSON.stringify(value))})`,
  );
  execFileSync(
    "/usr/bin/sqlite3",
    [
      "-bail",
      "-cmd",
      ".timeout 5000",
      join(directory, "profile", "library.sqlite"),
    ],
    {
      input: `BEGIN;
    INSERT INTO app_settings(id, value_json) VALUES ${rows.join(", ")}
      ON CONFLICT(id) DO UPDATE SET value_json = excluded.value_json;
    ${statements}
    COMMIT;`,
    },
  );
}

function transcriptFixture() {
  const words = spokenText.split(" ").map((text, index) => ({
    id: `word-${index}`,
    text,
    start_ms: index * 250,
    end_ms: (index + 1) * 250,
    channel: 1,
  }));
  return `
    INSERT INTO sessions(id, title) VALUES ('desktop-export', '${fixtureTitle}');
    INSERT INTO transcripts(id, session_id, source, started_at_ms, ended_at_ms, words_json)
      VALUES ('desktop-transcript', 'desktop-export', 'import', 0, 15000,
              ${quoted(JSON.stringify(words))});`;
}

async function openProfile(app, desktop, settings, statements) {
  await app.open();
  await desktop.closeApp();
  seedProfile(settings, statements);
  await app.open();
}

async function openExport(screen) {
  await screen.getByRole("button", "More", { exact: true }).tap();
  await screen.getByRole("menuitem", "Export", { exact: true }).tap();
  return screen.getByRole("dialog", "Export", { exact: true });
}

async function startSummaryProvider() {
  const requests = [];
  const server = createServer(async (request, response) => {
    if (request.method !== "POST" || request.url !== "/v1/chat/completions") {
      response.writeHead(404).end();
      return;
    }
    let body = "";
    for await (const chunk of request) body += chunk;
    requests.push(body);
    response.writeHead(200, { "Content-Type": "text/event-stream" });
    response.write(
      `data: ${JSON.stringify({ choices: [{ delta: { content: `## ${summary}` } }] })}\n\n`,
    );
    response.end(
      'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
    );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    server,
    requests,
    url: `http://127.0.0.1:${server.address().port}/v1`,
  };
}

test("generates a summary and exports it with the transcript to a chosen folder", async ({
  app,
  desktop,
  screen,
}) => {
  const defaultFolder = join(directory, "default-exports");
  const chosenFolder = join(directory, "chosen-exports");
  await mkdir(defaultFolder, { recursive: true });
  await mkdir(chosenFolder, { recursive: true });
  const realOllama = Boolean(ollamaUrl && ollamaModel);
  const { server, requests, url } = realOllama
    ? { url: ollamaUrl }
    : await startSummaryProvider();
  const summaryServer = new URL(url);
  assert.ok(["127.0.0.1", "[::1]"].includes(summaryServer.hostname));
  assert.ok(summaryServer.port, "Set an explicit port for the summary server");
  try {
    await openProfile(
      app,
      desktop,
      {
        "ai_provider:llm:ollama": { base_url: url },
        current_llm_provider: "ollama",
        current_llm_model: realOllama ? ollamaModel : "desktop-test-model",
        export_directory: defaultFolder,
        export_format: "md",
        export_include_summary: true,
        export_include_transcript: true,
      },
      transcriptFixture(),
    );
    await screen.getByRole("button", /^Desktop export check,/).tap();
    const finishNetworkCheck = monitorSockets(
      "Summary network sockets",
      summaryServer,
    );
    try {
      await screen.getByRole("button", "Generate summary").tap();
      await expect(
        screen.getByText(realOllama ? /Friday/i : summary).first(),
      ).toBeVisible({
        timeout: realOllama ? 60_000 : 15_000,
      });
    } finally {
      finishNetworkCheck();
    }
    if (requests) {
      assert.ok(
        requests.some((body) => body.includes("We will ship on Friday.")),
      );
    }

    const dialog = await openExport(screen);
    await dialog.getByRole("button", "Choose folder").tap();
    await desktop.keyboard.press("Meta+Shift+g");
    await desktop.keyboard.type(chosenFolder);
    await desktop.keyboard.press("Enter");
    await screen.getByRole("button", "Choose export folder").tap();
    await expect(dialog.getByText(chosenFolder).first()).toBeVisible();
    await dialog.getByRole("button", "Export", { exact: true }).tap();
    await expect(dialog).toBeHidden();

    const files = await readdir(chosenFolder);
    assert.equal(files.length, 1);
    assert.match(files[0], /\.md$/);
    const contents = await readFile(join(chosenFolder, files[0]), "utf8");
    assert.match(
      contents,
      realOllama ? /Friday/i : /Release planned for Friday/,
    );
    assert.match(contents, /We will ship on Friday\./);
    assert.deepEqual(await readdir(defaultFolder), []);
    const savedFolder = execFileSync(
      "/usr/bin/sqlite3",
      [
        join(directory, "profile", "library.sqlite"),
        "SELECT value_json FROM app_settings WHERE id = 'export_directory'",
      ],
      { encoding: "utf8" },
    );
    assert.equal(JSON.parse(savedFolder), defaultFolder);
  } finally {
    server?.close();
  }
});

test("shows live transcript text before recording stops", async ({
  app,
  desktop,
  screen,
}) => {
  const audio = join(directory, "speech.aiff");
  const liveSpeech = "We will ship on Friday. The meeting notes are ready.";
  execFileSync("/usr/bin/say", [
    "-r",
    "145",
    "-o",
    audio,
    Array(4).fill(liveSpeech).join(" "),
  ]);
  await openProfile(app, desktop, {
    current_stt_provider: "soniqo",
    current_stt_model: "soniqo-parakeet-streaming",
  });
  await screen.getByRole("button", "New note").tap();
  await screen.getByRole("button", "Record", { exact: true }).tap();
  const stop = screen.getByRole("button", "Stop", { exact: true });
  await expect(stop).toBeVisible({ timeout: 20_000 });
  await expect(screen.getByRole("tab", "Transcript")).toBeSelected();
  const finishNetworkCheck = monitorSockets("Recording network sockets");
  // Give the native audio tap and both model sessions time to start before playback.
  await delay(2500);
  const playback = execFile("/usr/bin/afplay", [audio]);
  try {
    const phrase = /ship\s+on\s+Friday|meeting\s+notes\s+are\s+ready/i;
    const deadline = Date.now() + 30_000;
    let spoken;
    while (!spoken && Date.now() < deadline) {
      const tree = await screen.tree();
      spoken = tree.match(phrase)?.[0];
      if (!spoken) await delay(250);
    }
    assert.ok(spoken, "The spoken phrase did not appear in the live transcript");
    await expect(stop).toBeVisible();
    console.log(`Live transcript visible before Stop: ${spoken}`);
    await screen.getByRole("tab", "Memos").tap();
    await expect(screen.getByRole("tab", "Memos")).toBeSelected();
  } finally {
    playback.kill();
    try {
      finishNetworkCheck();
    } finally {
      await stop.tap();
    }
  }
});
