# copilot-local

A wrapper CLI for [GitHub Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli) that makes it easy to use local LLMs. It reads environment variables from a profile-based config file and launches the `copilot` command with them set.

## Requirements

- Node.js 22+
- GitHub Copilot CLI

## Installation

```bash
npm install -g copilot-local
# or run on demand with npx
npx copilot-local <model>
```

## Configuration

Create `~/.config/copilot-local/settings.json` and define one or more profiles:

```json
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
```

Each key-value pair is exported as an environment variable before `copilot` is invoked.
Run `copilot help providers` for details on available environment variables.

## Usage

```bash
copilot-local <MODEL> [--config FILE] [-- copilot args]
```

| Argument | Description |
|---|---|
| `MODEL` | Profile name defined in the config file (required) |
| `--config FILE` | Path to the config file (default: `~/.config/copilot-local/settings.json`) |
| args after `--` | Passed through directly to `copilot` |

If no arguments are passed after the profile name, `copilot -i ""` is launched in interactive mode.

### Examples

```bash
# Interactive mode with ollama
copilot-local gpt-oss-20b-ollama

# Pass arguments to copilot
copilot-local gpt-oss-20b-lmstudio -- explain

# Use a custom config file
copilot-local gpt-oss-20b-ollama --config ~/my-settings.json
```

## See also

- [Use BYOK models with Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/use-byok-models)
