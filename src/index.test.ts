import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import type { Server } from "node:http";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const CLI = join(import.meta.dirname, "..", "dist", "index.js");
// Use full path to node so PATH overrides in child env don't affect spawning node itself
const NODE = process.execPath;

function runCli(
  args: string[],
  env: NodeJS.ProcessEnv = {},
): { stdout: string; stderr: string; status: number | null } {
  const result = spawnSync(NODE, [CLI, ...args], {
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
  return {
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    status: result.status,
  };
}

// Async variant: does not block the event loop, required when the CLI needs
// to reach a mock server running in the same process.
function runCliAsync(
  args: string[],
  env: NodeJS.ProcessEnv = {},
): Promise<{ stdout: string; stderr: string; status: number | null }> {
  return new Promise((resolve) => {
    const child = spawn(NODE, [CLI, ...args], {
      env: { ...process.env, ...env },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on("close", (status) => resolve({ stdout, stderr, status }));
  });
}

describe("copilot-local CLI", () => {
  let tmpDir: string;
  let configPath: string;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), "copilot-local-test-"));
    configPath = join(tmpDir, "settings.json");
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true });
  });

  it("exits 1 when config file does not exist", () => {
    const { stderr, status } = runCli([
      "some-model",
      "--config",
      "/nonexistent/path/settings.json",
    ]);
    expect(status).toBe(1);
    expect(stderr).toContain("Error: config file not found");
  });

  it("exits 1 when config file has invalid JSON", () => {
    writeFileSync(configPath, "{ invalid json }");
    const { stderr, status } = runCli(["some-model", "--config", configPath]);
    expect(status).toBe(1);
    expect(stderr).toContain("Error: failed to parse config file");
  });

  it("exits 1 when specified model is not in config", () => {
    writeFileSync(
      configPath,
      JSON.stringify({ "other-model": { COPILOT_MODEL: "other-model" } }),
    );
    const { stderr, status } = runCli([
      "missing-model",
      "--config",
      configPath,
    ]);
    expect(status).toBe(1);
    expect(stderr).toContain("'missing-model' not found");
    expect(stderr).toContain("other-model");
  });

  it("exits 1 when COPILOT_MODEL is not set in config", () => {
    writeFileSync(
      configPath,
      JSON.stringify({ "my-model": { SOME_OTHER_VAR: "value" } }),
    );
    const { stderr, status } = runCli(["my-model", "--config", configPath]);
    expect(status).toBe(1);
    expect(stderr).toContain("COPILOT_MODEL is not set");
  });

  it("warns about invalid env var names", () => {
    writeFileSync(
      configPath,
      JSON.stringify({
        "my-model": {
          "invalid-key": "value",
          "123invalid": "value2",
          COPILOT_MODEL: "my-model",
        },
      }),
    );
    // copilot is not installed in test env, so it exits 1 after the warnings
    const { stderr } = runCli(["my-model", "--config", configPath]);
    expect(stderr).toContain(
      "Warning: ignoring invalid env var name: invalid-key",
    );
    expect(stderr).toContain(
      "Warning: ignoring invalid env var name: 123invalid",
    );
  });

  it("shows error when copilot command is not found", () => {
    writeFileSync(
      configPath,
      JSON.stringify({ "my-model": { COPILOT_MODEL: "my-model" } }),
    );
    // Override PATH to ensure copilot is not found
    const { stderr, status } = runCli(["my-model", "--config", configPath], {
      PATH: "/nonexistent",
    });
    expect(status).toBe(1);
    expect(stderr).toContain("'copilot' command not found");
  });

  describe("completions command", () => {
    it("lists model names with --list", () => {
      writeFileSync(
        configPath,
        JSON.stringify({
          "model-a": { COPILOT_MODEL: "model-a" },
          "model-b": { COPILOT_MODEL: "model-b" },
        }),
      );
      const { stdout, status } = runCli([
        "completions",
        "--list",
        "--config",
        configPath,
      ]);
      expect(status).toBe(0);
      expect(stdout).toContain("model-a");
      expect(stdout).toContain("model-b");
    });

    it("outputs nothing with --list when config file does not exist", () => {
      const { stdout, status } = runCli([
        "completions",
        "--list",
        "--config",
        "/nonexistent/settings.json",
      ]);
      expect(status).toBe(0);
      expect(stdout).toBe("");
    });

    it("outputs zsh completion script", () => {
      const { stdout, status } = runCli(["completions", "zsh"]);
      expect(status).toBe(0);
      expect(stdout).toContain("compdef _copilot_local copilot-local");
    });

    it("outputs bash completion script", () => {
      const { stdout, status } = runCli(["completions", "bash"]);
      expect(status).toBe(0);
      expect(stdout).toContain(
        "complete -F _copilot_local_complete copilot-local",
      );
    });

    it("defaults to zsh when no shell argument given", () => {
      const { stdout, status } = runCli(["completions"]);
      expect(status).toBe(0);
      expect(stdout).toContain("compdef _copilot_local copilot-local");
    });

    it("exits 1 for unsupported shell", () => {
      const { stderr, status } = runCli(["completions", "fish"]);
      expect(status).toBe(1);
      expect(stderr).toContain("Error: unsupported shell: fish");
    });
  });

  describe("generate-config command", () => {
    let server: Server;
    let endpoint: string;

    function startServer(
      handler: (
        req: import("node:http").IncomingMessage,
        res: import("node:http").ServerResponse,
      ) => void,
    ): Promise<void> {
      server = createServer(handler);
      return new Promise((resolve) =>
        server.listen(0, "127.0.0.1", () => {
          const addr = server.address() as { port: number };
          endpoint = `http://127.0.0.1:${addr.port}/v1/models`;
          resolve();
        }),
      );
    }

    afterEach(
      () => new Promise<void>((resolve) => server?.close(() => resolve())),
    );

    it("outputs config JSON for each model returned by the endpoint", async () => {
      await startServer((_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            object: "list",
            data: [{ id: "model-a" }, { id: "model-b" }],
          }),
        );
      });

      const { stdout, status } = await runCliAsync([
        "generate-config",
        "--models-endpoint",
        endpoint,
      ]);
      expect(status).toBe(0);
      const config = JSON.parse(stdout) as Record<
        string,
        Record<string, unknown>
      >;
      expect(Object.keys(config)).toEqual(["model-a", "model-b"]);
      expect(config["model-a"].COPILOT_MODEL).toBe("model-a");
      expect(config["model-a"].COPILOT_PROVIDER_BASE_URL).toBe(
        endpoint.replace(/\/models$/, ""),
      );
      expect(config["model-a"].COPILOT_OFFLINE).toBe(false);
      expect(config["model-a"].COPILOT_PROVIDER_API_KEY).toBe("<YOUR_API_KEY>");
    });

    it("exits 1 when --models-endpoint is not specified", async () => {
      const { stderr, status } = await runCliAsync(["generate-config"]);
      expect(status).toBe(1);
      expect(stderr).toContain("Error: --models-endpoint is required");
    });

    it("exits 1 when the endpoint returns HTTP 500", async () => {
      await startServer((_req, res) => {
        res.writeHead(500);
        res.end("Internal Server Error");
      });

      const { stderr, status } = await runCliAsync([
        "generate-config",
        "--models-endpoint",
        endpoint,
      ]);
      expect(status).toBe(1);
      expect(stderr).toContain("Error: models endpoint returned HTTP 500");
    });

    it("exits 1 when the response format is not OpenAI-compatible", async () => {
      await startServer((_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ models: [{ name: "some-model" }] }));
      });

      const { stderr, status } = await runCliAsync([
        "generate-config",
        "--models-endpoint",
        endpoint,
      ]);
      expect(status).toBe(1);
      expect(stderr).toContain("Error: unexpected response format from");
    });

    it("exits 1 when the endpoint returns an empty model list", async () => {
      await startServer((_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ object: "list", data: [] }));
      });

      const { stderr, status } = await runCliAsync([
        "generate-config",
        "--models-endpoint",
        endpoint,
      ]);
      expect(status).toBe(1);
      expect(stderr).toContain("Error: no models found at");
    });

    it("exits 1 when the endpoint is unreachable", async () => {
      // Get a free port then immediately close it to guarantee ECONNREFUSED
      const tempServer = createServer();
      await new Promise<void>((resolve) =>
        tempServer.listen(0, "127.0.0.1", resolve),
      );
      const { port: closedPort } = tempServer.address() as { port: number };
      await new Promise<void>((resolve) => tempServer.close(() => resolve()));

      const { stderr, status } = await runCliAsync([
        "generate-config",
        "--models-endpoint",
        `http://127.0.0.1:${closedPort}/v1/models`,
      ]);
      expect(status).toBe(1);
      expect(stderr).toContain("Error: failed to fetch models from");
    });
  });
});
