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

const cli = cac("copilot-local");

cli
  .command("<model>", "Model name")
  .option("--config <file>", "Path to config JSON", { default: DEFAULT_CONFIG })
  .action(
    (modelName: string, options: { config: string; "--"?: string[] }) => {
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
        process.stderr.write(
          `url:   ${process.env.COPILOT_PROVIDER_BASE_URL}\n`,
        );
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
    },
  );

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
