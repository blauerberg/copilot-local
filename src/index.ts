import { spawnSync } from 'child_process';
import { readFileSync, existsSync } from 'fs';
import { homedir } from 'os';
import { join } from 'path';

const DEFAULT_CONFIG = join(homedir(), '.config', 'copilot-local', 'settings.json');

function showHelp(configPath: string): void {
  process.stderr.write(`Usage: copilot-local MODEL [--config FILE] [-- copilot args]

  MODEL          Model/profile name (required)
  --config FILE  Path to config JSON  [default: ${configPath}]

All other arguments are passed through to copilot.

Config file format (${configPath}):
  {
    "gpt-oss-20b-ollama": {
      "COPILOT_PROVIDER_BASE_URL": "http://localhost:11434/v1",
      "COPILOT_PROVIDER_API_KEY": "dummy",
      "COPILOT_PROVIDER_TYPE": "openai",
      "COPILOT_MODEL": "gpt-oss-20b",
      "COPILOT_PROVIDER_MAX_PROMPT_TOKENS": 32000,
      "COPILOT_PROVIDER_MAX_OUTPUT_TOKENS": 64000,
      "COPILOT_OFFLINE": true
    },
    "gpt-oss-20b-lmstudio": {
      "COPILOT_PROVIDER_BASE_URL": "http://localhost:1234/v1",
      "COPILOT_PROVIDER_API_KEY": "dummy",
      "COPILOT_PROVIDER_TYPE": "openai",
      "COPILOT_MODEL": "gpt-oss-20b",
      "COPILOT_PROVIDER_MAX_PROMPT_TOKENS": 32000,
      "COPILOT_PROVIDER_MAX_OUTPUT_TOKENS": 64000,
      "COPILOT_OFFLINE": true
    },
    "gpt-oss-20b-llama.cpp": {
      "COPILOT_PROVIDER_BASE_URL": "http://localhost:8080/v1",
      "COPILOT_PROVIDER_API_KEY": "dummy",
      "COPILOT_PROVIDER_TYPE": "openai",
      "COPILOT_MODEL": "gpt-oss-20b",
      "COPILOT_PROVIDER_MAX_PROMPT_TOKENS": 32000,
      "COPILOT_PROVIDER_MAX_OUTPUT_TOKENS": 64000,
      "COPILOT_OFFLINE": true
    }
  }
`);
}

const args = process.argv.slice(2);
let configPath = DEFAULT_CONFIG;
let profileName = '';
const copilotArgs: string[] = [];

let i = 0;
while (i < args.length) {
  const arg = args[i];
  if (arg === '-h' || arg === '--help') {
    showHelp(configPath);
    process.exit(0);
  } else if (arg === '--config') {
    configPath = args[++i] ?? '';
    i++;
  } else if (arg === '--') {
    copilotArgs.push(...args.slice(i + 1));
    break;
  } else if (arg.startsWith('-')) {
    copilotArgs.push(arg);
    i++;
  } else {
    if (!profileName) {
      profileName = arg;
    } else {
      copilotArgs.push(arg);
    }
    i++;
  }
}

if (!profileName) {
  process.stderr.write('Error: model name is required\n');
  showHelp(configPath);
  process.exit(1);
}

if (!existsSync(configPath)) {
  process.stderr.write(`Error: config file not found: ${configPath}\n`);
  process.exit(1);
}

let config: Record<string, Record<string, unknown>>;
try {
  config = JSON.parse(readFileSync(configPath, 'utf8')) as Record<string, Record<string, unknown>>;
} catch {
  process.stderr.write(`Error: failed to parse config file: ${configPath}\n`);
  process.exit(1);
  throw new Error(); // unreachable, for definite assignment
}

if (!(profileName in config)) {
  process.stderr.write(`Error: '${profileName}' not found in ${configPath}\n`);
  process.exit(1);
}

for (const [key, value] of Object.entries(config[profileName])) {
  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
    process.env[key] = String(value);
  } else {
    process.stderr.write(`Warning: ignoring invalid env var name: ${key}\n`);
  }
}

if (!process.env['COPILOT_MODEL']) {
  process.stderr.write(`Error: COPILOT_MODEL is not set in config '${profileName}'\n`);
  process.exit(1);
}

process.stderr.write(`model: ${process.env['COPILOT_MODEL']}\n`);
if (process.env['COPILOT_PROVIDER_BASE_URL']) {
  process.stderr.write(`url:   ${process.env['COPILOT_PROVIDER_BASE_URL']}\n`);
}

const finalArgs = copilotArgs.length > 0 ? copilotArgs : ['-i', ''];
const result = spawnSync('copilot', finalArgs, { stdio: 'inherit', env: process.env });
process.exit(result.status ?? 1);
