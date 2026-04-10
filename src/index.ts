import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import cac from "cac";

const DEFAULT_CONFIG = join(
  homedir(),
  ".config",
  "copilot-local",
  "settings.json",
);

function loadConfig(
  configPath: string,
): Record<string, Record<string, unknown>> | null {
  if (!existsSync(configPath)) return null;
  try {
    return JSON.parse(readFileSync(configPath, "utf8"));
  } catch {
    return null;
  }
}

const ZSH_COMPLETION_SCRIPT = `\
_copilot_local() {
  local -a models
  models=(\${(f)"$(copilot-local completions --list 2>/dev/null)"})
  _arguments \\
    '1:model name:(\${models[@]})' \\
    '--config[Path to config JSON]:file:_files' \\
    '--help[Show help]' \\
    '--version[Show version]'
}
compdef _copilot_local copilot-local
`;

const BASH_COMPLETION_SCRIPT = `\
_copilot_local_complete() {
  local cur="\${COMP_WORDS[COMP_CWORD]}"
  local models
  models=$(copilot-local completions --list 2>/dev/null)
  COMPREPLY=($(compgen -W "$models" -- "$cur"))
}
complete -F _copilot_local_complete copilot-local
`;

function deriveBaseUrl(modelsEndpoint: string): string {
  return modelsEndpoint.replace(/\/models$/, "");
}

function buildConfigTemplate(
  modelsEndpoint: string,
  models: string[],
): Record<string, Record<string, unknown>> {
  const baseUrl = deriveBaseUrl(modelsEndpoint);
  const config: Record<string, Record<string, unknown>> = {};
  for (const model of models) {
    config[model] = {
      COPILOT_PROVIDER_BASE_URL: baseUrl,
      COPILOT_PROVIDER_API_KEY: "<YOUR_API_KEY>",
      COPILOT_PROVIDER_TYPE: "openai",
      COPILOT_MODEL: model,
      COPILOT_PROVIDER_MAX_PROMPT_TOKENS: 32000,
      COPILOT_PROVIDER_MAX_OUTPUT_TOKENS: 64000,
      COPILOT_OFFLINE: false,
    };
  }
  return config;
}

const cli = cac("copilot-local");

cli
  .command(
    "generate-config",
    "Generate a config file template from a models endpoint",
  )
  .option(
    "--models-endpoint <url>",
    "OpenAI-compatible /v1/models endpoint URL",
  )
  .action((options: { modelsEndpoint?: string }) => {
    const endpoint = options.modelsEndpoint;
    if (!endpoint) {
      process.stderr.write("Error: --models-endpoint is required\n");
      process.exit(1);
      return;
    }

    (async () => {
      let response: Response;
      try {
        response = await fetch(endpoint, {
          signal: AbortSignal.timeout(10_000),
        });
      } catch (e) {
        process.stderr.write(
          `Error: failed to fetch models from ${endpoint}: ${(e as Error).message}\n`,
        );
        process.exit(1);
        return;
      }

      if (!response.ok) {
        process.stderr.write(
          `Error: models endpoint returned HTTP ${response.status}\n`,
        );
        process.exit(1);
        return;
      }

      const json = (await response.json()) as unknown;
      if (
        typeof json !== "object" ||
        json === null ||
        !Array.isArray((json as { data?: unknown }).data)
      ) {
        process.stderr.write(
          `Error: unexpected response format from ${endpoint}\n`,
        );
        process.exit(1);
        return;
      }

      const models = (json as { data: { id: unknown }[] }).data
        .map((m) => m.id)
        .filter((id): id is string => typeof id === "string");

      if (models.length === 0) {
        process.stderr.write(`Error: no models found at ${endpoint}\n`);
        process.exit(1);
        return;
      }

      const config = buildConfigTemplate(endpoint, models);
      process.stdout.write(`${JSON.stringify(config, null, 2)}\n`);
      process.exit(0);
    })();
  });

cli
  .command("completions [shell]", "Output shell completion script")
  .option("--config <file>", "Path to config JSON", { default: DEFAULT_CONFIG })
  .option("--list", "List available model names (used by completion scripts)")
  .action(
    (
      shell: string | undefined,
      options: { config: string; list?: boolean },
    ) => {
      if (options.list) {
        const config = loadConfig(options.config);
        if (config) {
          process.stdout.write(`${Object.keys(config).join("\n")}\n`);
        }
        return;
      }
      const targetShell = shell ?? "zsh";
      if (targetShell === "zsh") {
        process.stdout.write(ZSH_COMPLETION_SCRIPT);
      } else if (targetShell === "bash") {
        process.stdout.write(BASH_COMPLETION_SCRIPT);
      } else {
        process.stderr.write(`Error: unsupported shell: ${targetShell}\n`);
        process.exit(1);
      }
    },
  );

cli
  .command("<model>", "Model name")
  .option("--config <file>", "Path to config JSON", { default: DEFAULT_CONFIG })
  .action((modelName: string, options: { config: string; "--"?: string[] }) => {
    const configPath = options.config;
    const copilotArgs = options["--"] ?? [];

    if (!existsSync(configPath)) {
      process.stderr.write(`Error: config file not found: ${configPath}\n`);
      process.exit(1);
    }

    let config: Record<string, Record<string, unknown>>;
    try {
      config = JSON.parse(readFileSync(configPath, "utf8")) as Record<
        string,
        Record<string, unknown>
      >;
    } catch {
      process.stderr.write(
        `Error: failed to parse config file: ${configPath}\n`,
      );
      process.exit(1);
      throw new Error(); // unreachable, for definite assignment
    }

    if (!(modelName in config)) {
      const available = Object.keys(config).join(", ");
      process.stderr.write(
        `Error: '${modelName}' not found in ${configPath}\n` +
          `Available models: ${available}\n`,
      );
      process.exit(1);
    }

    for (const [key, value] of Object.entries(config[modelName])) {
      if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
        process.env[key] = String(value);
      } else {
        process.stderr.write(
          `Warning: ignoring invalid env var name: ${key}\n`,
        );
      }
    }

    if (!process.env.COPILOT_MODEL) {
      process.stderr.write(
        `Error: COPILOT_MODEL is not set in config '${modelName}'\n`,
      );
      process.exit(1);
    }

    process.stderr.write(`model: ${process.env.COPILOT_MODEL}\n`);
    if (process.env.COPILOT_PROVIDER_BASE_URL) {
      process.stderr.write(`url:   ${process.env.COPILOT_PROVIDER_BASE_URL}\n`);
    }

    const finalArgs = copilotArgs.length > 0 ? copilotArgs : ["-i", ""];
    const result = spawnSync("copilot", finalArgs, {
      stdio: "inherit",
      env: process.env,
    });
    if (result.error) {
      const err = result.error as NodeJS.ErrnoException;
      if (err.code === "ENOENT") {
        process.stderr.write(
          "Error: 'copilot' command not found. Please install GitHub Copilot CLI.\n" +
            "  https://docs.github.com/en/copilot/how-tos/copilot-cli\n",
        );
      } else {
        process.stderr.write(`Error: ${err.message}\n`);
      }
      process.exit(1);
    }
    process.exit(result.status ?? 1);
  });

cli.help();
cli.version("0.1.0");

try {
  cli.parse();
} catch (e) {
  if (e instanceof Error) {
    process.stderr.write(`Error: ${e.message}\n\n`);
  }
  cli.outputHelp();
  process.exit(1);
}
