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

Create `~/.config/copilot-local/settings.json` and define one or more local models:

```json
{
  "gpt-oss-20b": {
    "COPILOT_PROVIDER_BASE_URL": "http://localhost:11434/v1",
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

| Argument        | Description                                                                |
| --------------- | -------------------------------------------------------------------------- |
| `MODEL`         | Profile name defined in the config file (required)                         |
| `--config FILE` | Path to the config file (default: `~/.config/copilot-local/settings.json`) |
| args after `--` | Passed through directly to `copilot`                                       |

If no arguments are passed after the profile name, `copilot -i ""` is launched in interactive mode.

### Examples

```bash
# Interactive mode
copilot-local gpt-oss-20b

# Pass arguments to copilot
copilot-local gpt-oss-20b -- version

# Use a custom config file
copilot-local gpt-oss-20b --config ~/my-settings.json
```

## Shell Completion

Tab completion for model names can be enabled with the `completions` command.

**zsh** — add to `~/.zshrc`:

```zsh
eval "$(copilot-local completions zsh)"
```

**bash** — add to `~/.bashrc`:

```bash
eval "$(copilot-local completions bash)"
```

After reloading your shell, pressing `<Tab>` after `copilot-local` will show the model names defined in your config file as candidates.

## Troubleshooting

**`Error: 'copilot' command not found`**
GitHub Copilot CLI is not installed or not in your PATH.
Follow the [installation guide](https://docs.github.com/en/copilot/how-tos/copilot-cli) and make sure `copilot` is available in your shell.

**`Error: config file not found`**
The config file does not exist at the default path (`~/.config/copilot-local/settings.json`).
Create the file as shown in the [Configuration](#configuration) section, or pass a custom path with `--config`.

**`Error: failed to parse config file`**
The config file contains invalid JSON. Validate it with a JSON linter or run:

```bash
node -e "JSON.parse(require('fs').readFileSync(process.env.HOME+'/.config/copilot-local/settings.json','utf8'))"
```

**`Error: '<model>' not found`**
The profile name you passed does not exist in the config file.
The error message lists the available profile names.

## Contributing

```bash
# Install dependencies
npm install

# Build (compiles TypeScript to dist/)
npm run build

# Run linter
npm run lint

# Auto-fix formatting
npm run format

# Run tests
npm test
```

## See also

- [Use BYOK models with Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/use-byok-models)
