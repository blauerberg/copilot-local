import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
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
});
