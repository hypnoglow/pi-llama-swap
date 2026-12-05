# pi-llama-swap

`@hypnoglow/pi-llama-swap` is a [Pi](https://pi.dev) extension that exposes a running [llama-swap](https://github.com/mostlygeek/llama-swap) instance as a dynamic Pi provider.

It discovers the models advertised by llama-swap, maps their capabilities to Pi, and sends chat requests through the OpenAI-compatible Chat Completions API. llama-swap remains responsible for starting, stopping, and swapping the underlying inference servers.

This is an independently published package and a substantially reworked fork of [danielmeneses/pi-llama-swap](https://github.com/danielmeneses/pi-llama-swap). It keeps the `llama-swap` provider ID and configuration format for drop-in migration. See [project status](#status) for the differences from the upstream project and credits.

## Table of Contents

- [Features](#features)
- [How it works](#how-it-works)
- [Requirements](#requirements)
- [Quick start](#quick-start)
  - [Configure llama-swap](#1-configure-llama-swap)
  - [Install the package](#2-install-the-package)
  - [Select a model](#3-select-a-model)
- [Installation](#installation)
  - [Upgrade](#upgrade)
  - [Migration](#migration)
- [Configuration](#configuration)
  - [Defaults](#defaults)
  - [Config file](#config-file)
  - [Environment variables](#environment-variables)
  - [Authentication](#authentication)
- [Model setup](#model-setup)
  - [Context](#context)
  - [Capabilities](#capabilities)
    - [Image input](#image-input)
    - [Reasoning](#reasoning)
      - [Qwen3.6](#qwen36)
      - [Qwen3.8](#qwen38)
- [Troubleshooting](#troubleshooting)
- [Development](#development)
- [Status](#status)
- [License](#license)

## Features

- **Dynamic model discovery** — Lists the models exposed by llama-swap and makes them available through Pi's `llama-swap` provider.
- **OpenAI-compatible chat** — Sends Pi chat requests through llama-swap's `openai-completions` API, including streaming responses.
- **Capability mapping** — Maps llama-swap metadata to Pi model settings such as context window, maximum output tokens, and image input.
- **Runtime context detection** — Reads the actual context size of running upstream servers through `/running` and `/props`, with safe fallbacks when metadata is unavailable.
- **Vision model support** — Recognizes text and image input modalities advertised by llama-swap.
- **Reasoning controls** — Supports Qwen3.6, Qwen3.8, and Qwen4 reasoning controls from explicit model metadata.
- **Flexible configuration** — Supports default settings, a user config file, and environment variable overrides for remote servers and API keys.

The extension does not download models, start llama-swap, or manage llama-swap's YAML configuration. llama-swap remains responsible for model routing and for starting, stopping, and swapping upstream inference servers.

## How it works

The three components have separate responsibilities:

1. llama-swap maps a model ID to a command and starts the upstream server on demand.
2. This extension reads llama-swap's model catalog and registers those models with Pi.
3. Pi sends `POST /v1/chat/completions` to llama-swap with the selected model ID.

The normal data flow is:

```mermaid
flowchart TD
    Pi[Pi]
    Extension[pi-llama-swap extension]
    Swap[llama-swap]
    Upstream[selected upstream model]

    Pi -->|loads extension| Extension
    Extension -->|GET /v1/models<br/>GET /running| Swap
    Swap -->|model list and runtime metadata| Extension
    Pi -->|POST /v1/chat/completions| Swap
    Swap -->|starts and routes| Upstream
    Upstream -->|response stream| Swap
    Swap -->|response stream| Pi
```

In Pi, a discovered model is selected as `llama-swap/<model-id>` through `/model` or the `--model` option.

## Requirements

- Pi with TypeScript extension and package support.
- Node.js 22.19 or newer.
- A reachable llama-swap server.
- An OpenAI-compatible upstream server for each model configured in llama-swap, such as `llama-server`.
- If llama-swap authentication is enabled, an API key configured in both llama-swap and this extension.

## Quick start

### 1. Configure llama-swap

Create a `config.yaml`. This example uses the Qwen3.8 27B Q4_K_M thinking profile; adjust the quantization and runtime flags for your hardware.

```yaml
# yaml-language-server: $schema=https://raw.githubusercontent.com/mostlygeek/llama-swap/main/config-schema.json

models:
  "Qwen3.8 27B Q4_K_M - Thinking":
    macros:
      ctx_size: 262144
    capabilities:
      in: [text, image]
      tools: true
      context: ${ctx_size}
    metadata:
      output_length: 131072
      reasoning:
        format: qwen3.8
        levels: [low, medium, xhigh]
    cmd: |
      llama-server
      --port ${PORT}
      -hf unsloth/Qwen3.8-27B-GGUF:UD-Q4_K_M
      --ctx-size ${ctx_size}
      --flash-attn on
      --cache-type-k q8_0
      --cache-type-v q8_0
```

`capabilities.context` tells clients the supported context window before the model is loaded. Keep it consistent with `--ctx-size` when possible. The official [llama-swap configuration reference](https://github.com/mostlygeek/llama-swap/blob/main/docs/configuration.md) contains the complete schema and examples for groups, aliases, filters, profiles, and other features.

Start llama-swap on a local address:

```bash
llama-swap --config ~/llama-swap/config.yaml --listen 127.0.0.1:8080
```

Check the two endpoints used by this extension:

```bash
curl --fail http://127.0.0.1:8080/v1/models
curl --fail http://127.0.0.1:8080/running
```

The first command must return a JSON object with a `data` array containing `Qwen3.8 27B Q4_K_M - Thinking`.

### 2. Install the package

For the recommended npm installation:

```bash
pi install npm:@hypnoglow/pi-llama-swap
pi
```

### 3. Select a model

Inside Pi, run `/model` and select the model under the `llama-swap` provider. The first request for an unloaded model can take longer because llama-swap starts the upstream process before forwarding the request.

## Installation

Install the published npm package:

```bash
pi install npm:@hypnoglow/pi-llama-swap
```

Or install from Git:

```bash
pi install git:github.com/hypnoglow/pi-llama-swap
```

Or install a local checkout:

```bash
git clone https://github.com/hypnoglow/pi-llama-swap.git
cd pi-llama-swap
npm install
pi install .
```

Pi packages run with the same system permissions as Pi itself. Install only a source you trust. See Pi's [package documentation](https://pi.dev/docs/latest/packages) for project-local installs, pinned refs, updates, and package filtering.

### Upgrade

Upgrade an npm installation:

```bash
pi update npm:@hypnoglow/pi-llama-swap
```

Upgrade a Git installation:

```bash
pi update git:github.com/hypnoglow/pi-llama-swap
```

For a local checkout, update the repository and reinstall its dependencies:

```bash
git pull --ff-only
npm install
```

Restart or reload Pi after upgrading. Pinned npm versions and Git refs stay pinned until you explicitly install a different version or ref.

### Migration

The original package and this fork use the same `llama-swap` provider ID and configuration format. Do not load them together: remove the currently installed source before installing the other package. Use `pi list` to see the exact source recorded in Pi settings.

Both directions preserve the connection settings in `~/.pi/agent/pi-llama-swap.json` and the `LLAMA_SWAP_URL`, `LLAMA_SWAP_PORT`, and `LLAMA_SWAP_API_KEY` environment variables. The implementation and feature sets are not identical; review [project status](#status) when switching back to upstream.

To migrate from the original package to this fork, remove the current source and install the fork. For an npm installation:

```bash
pi remove npm:@danielmeneses/pi-llama-swap
pi install npm:@hypnoglow/pi-llama-swap
```

For a Git installation, remove `git:github.com/danielmeneses/pi-llama-swap` instead. For a local checkout, remove the exact path shown by `pi list`.

To migrate from this fork back to the original package, use the reverse commands. For an npm installation:

```bash
pi remove npm:@hypnoglow/pi-llama-swap
pi install npm:@danielmeneses/pi-llama-swap
```

If this fork was installed from Git, remove `git:github.com/hypnoglow/pi-llama-swap` instead. For a local checkout, remove the exact path shown by `pi list`.

## Configuration

### Defaults

The extension works without an extension config file when llama-swap listens at the default endpoint.

| Setting | Default |
|---------|---------|
| Origin | `http://127.0.0.1` |
| Port | `8080` |
| API base path | `/v1` |
| API base URL | `http://127.0.0.1:8080/v1` |

### Config file

Create `~/.pi/agent/pi-llama-swap.json` when the server uses a different address, a custom API path, or authentication:

```json
{
  "origin": "http://192.168.1.20",
  "port": 8080,
  "basePath": "/v1",
  "apiKey": "sk-example"
}
```

| Field | Description |
|-------|-------------|
| `origin` | Scheme and host, for example `http://127.0.0.1` or `http://192.168.1.20`. |
| `port` | TCP port from `1` to `65535`. |
| `basePath` | API path prefix. The extension normalizes it to end in `/v1`; the default is `/v1`. |
| `apiKey` | Bearer token sent to llama-swap when authentication is enabled. |

Configuration is resolved in this order:

```text
defaults -> ~/.pi/agent/pi-llama-swap.json -> environment variables
```

The file is read when the extension starts. Restart Pi or reload the extension after changing connection settings manually.

### Environment variables

Environment variables have the highest precedence:

| Variable | Description |
|----------|-------------|
| `LLAMA_SWAP_URL` | Origin URL with an optional port and path, for example `http://192.168.1.20:8080/v1`. |
| `LLAMA_SWAP_PORT` | Port override applied after `LLAMA_SWAP_URL`. |
| `LLAMA_SWAP_API_KEY` | API key override. |

Example:

```bash
export LLAMA_SWAP_URL=http://127.0.0.1:8080/v1
export LLAMA_SWAP_API_KEY=sk-example
pi -e /path/to/pi-llama-swap
```

### Authentication

If llama-swap has no `apiKeys`, keep it bound to localhost unless you intentionally protect it elsewhere. If it uses API keys, configure the same key in the extension:

```yaml
# llama-swap config.yaml
apiKeys:
  - sk-example
```

```json
{
  "apiKey": "sk-example"
}
```

Or use `LLAMA_SWAP_API_KEY`. The key is sent as `Authorization: Bearer <key>` for model discovery and requests. A 401 during discovery means Pi cannot populate the model list until the real key is configured.

Keep the config file private when it contains a key:

```bash
chmod 600 ~/.pi/agent/pi-llama-swap.json
```

When llama-swap does not require authentication, the extension uses a local placeholder internally so Pi can keep the discovered models available. The placeholder is not a substitute for a configured llama-swap API key.

## Model setup

### Context

Configure the context in llama-swap's model entry, not in the Pi extension. Set the same value in `capabilities.context` and the upstream server's `--ctx-size` option. A macro keeps the two settings synchronized:

```yaml
models:
  my-model:
    macros:
      ctx_size: 32768
    capabilities:
      context: ${ctx_size}
    metadata:
      output_length: 8192
    cmd: |
      llama-server
      --port ${PORT}
      --model /models/my-model.gguf
      --ctx-size ${ctx_size}
```

`capabilities.context` lets Pi advertise the correct context before the model is loaded. `--ctx-size` sets the actual llama-server context. Once a model is running, the extension may read its runtime context from llama-swap, but it never changes that value. If no context is reported, the fallback is `262144` tokens (256K), so set an explicit value for models with a smaller context.

When present, `metadata.output_length` configures Pi's maximum output tokens. Otherwise the extension uses a safe fallback based on the resolved context.

### Capabilities

#### Image input

For an unloaded vision model, declare its input modalities in llama-swap:

```yaml
models:
  "Qwen3.8 27B Q4_K_M - Thinking":
    capabilities:
      in: [text, image]
      tools: true
      context: 262144
    cmd: |
      llama-server
      --port ${PORT}
      -hf unsloth/Qwen3.8-27B-GGUF:UD-Q4_K_M
      --ctx-size 262144
```

llama-swap exposes this as `architecture.input_modalities` in `/v1/models`, which the extension maps to Pi's `input` field. An explicit `in: [text]` declaration makes the Pi model text-only. Models without an explicit image capability are treated as text-only.

#### Reasoning

##### Qwen3.6

Qwen3.6 has a boolean thinking control rather than reasoning-effort levels. Thinking is enabled by default and can be disabled with `chat_template_kwargs.enable_thinking: false`. Mark a configured base model with the explicit `qwen3.6` format:

```yaml
models:
  "Qwen3.6 35B A3B Q4_K_M":
    metadata:
      reasoning:
        format: qwen3.6
```

Pi maps this format to `qwen-chat-template`, which sends `enable_thinking` and `preserve_thinking` without `reasoning_effort`. Because Pi has no separate `on` level, the extension restricts the thinking picker to `off` and `medium`; `medium` is the canonical enabled label and uses the model's default thinking behavior. Do not add a `levels` list to Qwen3.6 metadata, and keep its sampling parameters in llama-swap. Aliases are not required just to toggle thinking.

##### Qwen3.8

Reasoning support has been tested with Qwen3.8. Keep sampling profiles in llama-swap and declare the thinking model's capability:

```yaml
includeAliasesInList: true

models:
  "Qwen3.8 27B Q4_K_M - Thinking":
    macros:
      ctx_size: 262144
    capabilities:
      in:
        - text
        - image
      tools: true
      context: ${ctx_size}
    metadata:
      output_length: 131072
      reasoning:
        format: qwen3.8
        levels: [low, medium, xhigh]
    filters:
      setParamsByID:
        "${MODEL_ID}":
          temperature: 1.0
          top_k: 20
          top_p: 0.95
          min_p: 0.0
          presence_penalty: 0.0
          repeat_penalty: 1.0
        "Qwen3.8 27B Q4_K_M - Instruct":
          temperature: 0.7
          top_k: 20
          top_p: 0.8
          min_p: 0.0
          presence_penalty: 1.5
          repeat_penalty: 1.0
          chat_template_kwargs:
            enable_thinking: false
            preserve_thinking: true
    cmd: |
      llama-server
      --port ${PORT}
      -hf unsloth/Qwen3.8-27B-GGUF:UD-Q4_K_M
      --ctx-size ${ctx_size}
      --flash-attn on
      --cache-type-k q8_0
      --cache-type-v q8_0
```

`includeAliasesInList: true` is needed if the generated alias should appear in Pi's model picker. The base model is registered with Pi reasoning controls for the declared levels. The `Qwen3.8 27B Q4_K_M - Instruct` alias remains a non-reasoning Pi model, while llama-swap applies its alias-specific request parameters. Unknown formats, malformed level lists, missing metadata, and aliases are treated as non-reasoning.

##### Qwen4

The Qwen4 chat template uses a different effort set than Qwen3.8: `reasoning_effort` accepts `off`, `low`, `high`, and `xhigh`, and rejects `medium`. Declare the `qwen4` format with the supported levels:

```yaml
models:
  "Qwen4 35B A3B":
    metadata:
      output_length: 131072
      reasoning:
        format: qwen4
        levels: [off, low, high, xhigh]
```

Pi sends `enable_thinking`, `reasoning_effort`, and `preserve_thinking` as `chat_template_kwargs`. Declaring `off` adds `off` to the thinking picker; selecting it sends `enable_thinking: false` without `reasoning_effort`. Other levels send `enable_thinking: true` with the declared effort. `medium` stays unavailable because the Qwen4 template rejects it. Omit `off` from `levels` to keep thinking always on, as with Qwen3.8.

The extension only maps reasoning metadata and does not store, invent, or modify sampling parameters.

## Troubleshooting

Start here:

```bash
curl --fail --silent http://127.0.0.1:8080/v1/models | jq .
curl --fail --silent http://127.0.0.1:8080/running | jq .
pi -e /path/to/pi-llama-swap --list-models
```

**Why can't the extension reach llama-swap?**

Confirm that llama-swap is running, then check `origin`, `port`, and `basePath`. Test the exact URL with `curl`.

**Why do I get HTTP 401 during startup?**

Set `apiKey` in `~/.pi/agent/pi-llama-swap.json` or `LLAMA_SWAP_API_KEY`. It must match one of llama-swap's `apiKeys`.

**Why does the provider have zero models?**

Run `curl http://127.0.0.1:8080/v1/models` and verify that `data` is a non-empty array. Check llama-swap's YAML and logs.

**Why is a model missing from `/model`?**

Use the exact ID returned by `/v1/models`. For aliases, enable `includeAliasesInList: true`. Restart Pi after changing the catalog.

**Why does chat start slowly?**

This is expected for an unloaded model: llama-swap starts the configured upstream before forwarding the first request.

**Why is image input unavailable?**

Add `capabilities.in: [text, image]` and confirm that `/v1/models` contains `architecture.input_modalities` with `image`.

**Why is the context size wrong?**

Set `capabilities.context` in llama-swap and keep it consistent with `--ctx-size`. Restart Pi after changing the catalog.

## Development

```bash
npm install
npm test
npm run check
```

## Status

This project is a fork of [danielmeneses/pi-llama-swap](https://github.com/danielmeneses/pi-llama-swap). Many thanks to
Daniel Meneses for creating the original extension and providing a clean foundation for Pi and llama-swap integration.
Thanks also to the upstream contributors who helped improve the original project.

The original purpose remains the same: discover models from a running llama-swap instance and expose them through Pi.
Here is a list of the major differences from the upstream project:

- **Added:** Qwen3.8 reasoning support with tested `low`, `medium`, and `xhigh` levels, including separate non-reasoning aliases.
- **Added:** Qwen4 reasoning support with `off`, `low`, `high`, and `xhigh` levels through the `qwen4` metadata format.
- **Added:** Explicit Qwen3.6 thinking support through the local Qwen chat-template control.
- **Added:** Explicit image-input capability discovery from llama-swap model metadata.
- **Added:** Bounded discovery requests with a shared JSON transport, authentication headers, timeout handling, and clearer HTTP/JSON errors.
- **Added:** Stricter configuration parsing and normalization for config-file and environment-variable values.
- **Added:** Focused tests for reasoning metadata and the shared HTTP transport.
- **Added:** A substantially expanded README covering installation, llama-swap configuration, model setup, authentication, and troubleshooting.
- **Removed:** `/llama-swap-set-context-length` and persisted `contextOverrides`. Context is now configured in llama-swap with `capabilities.context` and the upstream server's `--ctx-size`; the extension treats the server as authoritative.
- **Changed:** The image-input default is now explicit: models without a declared image capability are registered as text-only.
- **Refactored:** The extension's discovery HTTP logic was consolidated without changing the chat request path managed by Pi's provider API.

## License

Apache-2.0. See [LICENSE](./LICENSE).
