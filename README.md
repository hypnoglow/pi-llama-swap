# pi-llama-swap

Pi coding agent extension that registers a **llama-swap** provider and discovers models from a running [llama-swap](https://github.com/mostlygeek/llama-swap) instance.

## What it does

- Injects provider `llama-swap` with models from `GET /v1/models`
- Resolves per-model context from llama-swap APIs (`/v1/models`, `/running`) with 256K default — see [Context window](#context-window-per-model)
- Reads image-input support from llama-swap `/v1/models` capabilities without loading models
- Reads optional reasoning capabilities from llama-swap model metadata
- Uses OpenAI Chat Completions API (`openai-completions`) for streaming
- Reads optional config from `~/.pi/agent/pi-llama-swap.json` to override defaults

## Requirements

- [pi](https://github.com/badlogic/pi-mono) coding agent (`@earendil-works/pi-coding-agent`)
- [llama-swap](https://github.com/mostlygeek/llama-swap) running and reachable
- Node.js 22.19+

## Quick start

```bash
# Terminal 1: start llama-swap (example)
llama-swap --config ~/llama-swap/config.yaml --listen 127.0.0.1:8080

# Terminal 2: load extension
cd /path/to/pi-llama-swap
pi -e .
```

In pi: `/model` → pick `llama-swap/your-model-id`.

### Commands

| Command | Args | Description |
|---------|------|-------------|
| `/llama-swap-set-context-length` | `<number>` or `auto` | Override context window for the current model (`auto` removes override and uses auto-detection) |

Verify from CLI:

```bash
pi -e . --list-models | grep llama-swap
curl http://127.0.0.1:8080/v1/models
```

## Configuration

### Defaults

| Setting | Default |
|---------|---------|
| Origin | `http://127.0.0.1` |
| Port | `8080` |
| Base URL | `http://127.0.0.1:8080/v1` |

No config file needed when llama-swap runs on the defaults above.

### Config file

Create `~/.pi/agent/pi-llama-swap.json` to override defaults:

```json
{
  "origin": "http://127.0.0.1",
  "port": 8080,
  "apiKey": "optional-key",
  "contextOverrides": {
    "my-model": 32768
  }
}
```

| Field | Description |
|-------|-------------|
| `origin` | Scheme + host (e.g. `http://192.168.1.10`) |
| `port` | TCP port (1–65535) |
| `basePath` | API path prefix (default `/v1`; normalized to end with `/v1`) |
| `apiKey` | Bearer token when llama-swap uses `apiKeys` |
| `contextOverrides` | Per-model context overrides (model id → tokens). Use `/llama-swap-set-context-length` instead of editing manually. |

Load order: **defaults → `~/.pi/agent/pi-llama-swap.json` → environment variables**.

### Context window (per model)

Context size is auto-detected from llama-swap's `/v1/models` and `/running` endpoints at startup, with a default of **256K** when nothing reports a value. User overrides set via `/llama-swap-set-context-length` take precedence over all auto-detected values.

For immediate discovery before a model is loaded, declare the context in the llama-swap model capabilities. A model-level macro keeps the server command and advertised value in sync:

```yaml
models:
  my-model:
    macros:
      ctx_size: 32768
    capabilities:
      context: ${ctx_size}
    cmd: |
      llama-server
      --port ${PORT}
      --model /path/to/model.gguf
      --ctx-size ${ctx_size}
```

llama-swap exposes this value as `context_length` in `/v1/models`, so the extension can use it without starting the model. For already-running models, `/running` and the upstream `/props` endpoint provide the actual `n_ctx` as a fallback.

### Image input

Recent llama-swap versions can advertise input modalities for unloaded models:

```yaml
models:
  my-vision-model:
    capabilities:
      in: [text, image]
      out: [text]
    cmd: llama-server --port ${PORT} --model /path/to/model.gguf
```

The extension reads `architecture.input_modalities` from `/v1/models`. Explicit `[text]` models are registered as text-only, while `[text, image]` models accept images. When capabilities are absent, image input remains enabled for compatibility with older llama-swap configurations.

### Reasoning

Reasoning support is opt-in. Add capability metadata to a configured Thinking model and keep sampling profiles in llama-swap filters:

```yaml
includeAliasesInList: true

models:
  "Qwen3.8 27B Q4_K_M - Thinking":
    metadata:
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
```

The configured model is registered in Pi with the declared reasoning levels. Aliases remain non-reasoning request profiles, so selecting Instruct disables Pi thinking controls while llama-swap applies its Instruct parameters. Selecting Thinking exposes only `low`, `medium`, and `xhigh`; Pi sends the selected effort through Qwen3.8's chat-template kwargs.

The extension never stores or changes sampling parameters. Unknown formats, malformed levels, missing metadata, and alias entries remain non-reasoning.

```bash
# Restrict permissions when storing API keys
chmod 600 ~/.pi/agent/pi-llama-swap.json
```

### Environment variables

Optional runtime overrides (highest precedence):

| Variable | Purpose |
|----------|---------|
| `LLAMA_SWAP_URL` | Origin URL (scheme + host, optional port/path) |
| `LLAMA_SWAP_PORT` | Port override |
| `LLAMA_SWAP_API_KEY` | API key override |

## Auth

If llama-swap uses `apiKeys` in its config, set `"apiKey"` in `pi-llama-swap.json` or `LLAMA_SWAP_API_KEY`.

Without a key, extension uses placeholder `local-no-auth` so models appear in `/model`. Pi may send `Authorization: Bearer local-no-auth`; most unsecured local installs ignore it.

## Troubleshooting

| Symptom | What to try |
|---------|-------------|
| `Cannot reach llama-swap` | Start llama-swap; check `origin`/`port` in config file |
| HTTP 401 | Set `apiKey` in config or `LLAMA_SWAP_API_KEY` |
| 0 models | Ensure models in llama-swap config; `curl http://127.0.0.1:8080/v1/models` |
| Extension loads but chat fails | Confirm model id; first request may load model (slow) |
| Config ignored | File must be `~/.pi/agent/pi-llama-swap.json`; restart pi after edits |

## Project layout

```
pi-llama-swap/
├── index.ts          # Extension entry
├── lib/
│   ├── config.ts     # Load ~/.pi/agent/pi-llama-swap.json
│   ├── url.ts        # URL building
│   ├── client.ts     # GET /v1/models
│   ├── context.ts    # Context window from llama-swap APIs
│   ├── reasoning.ts  # Reasoning capability mapping
│   ├── provider.ts   # registerProvider
│   └── types.ts
├── package.json
├── test/
└── README.md
```

## License

MIT (see repository if published).
