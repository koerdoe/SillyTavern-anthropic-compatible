# Anthropic Compatible

Adds **Anthropic Compatible** as a separate Chat Completion Source in SillyTavern.

The new source uses SillyTavern's native Claude request path internally. This preserves Anthropic message conversion, Claude presets, prompt caching, thinking, tool calling, tokenization, streaming, assistant prefill, and stopping strings while keeping the official Claude source and compatible connection settings separate.

## Installation

Install the frontend extension through SillyTavern's **Extensions > Install extension** dialog:

```text
https://github.com/koerdoe/SillyTavern-anthropic-compatible
```

To enable model fetching, copy the repository's `server-plugin` directory to:

```text
SillyTavern/plugins/anthropic-compatible
```

Then set `enableServerPlugins: true` in SillyTavern's `config.yaml` and restart SillyTavern. The server plugin is only required for fetching models; custom model entry and compatible requests work without it.

## Usage

1. Select **Chat Completion** as the API.
2. Choose **Anthropic Compatible** under **Chat Completion Source**.
3. Enter the provider base URL without `/messages`, for example `https://provider.example/v1`.
4. Enter the provider API key and use the refresh button to fetch models from `{baseUrl}/models`.
5. Pick a fetched model or type any custom model ID in the same field.
6. Click SillyTavern's normal **Connect** button.

Compatible connection settings are stored independently by the extension. Selecting the official **Claude** source restores the previous native Claude endpoint, proxy password, and model.

The feature is split into two independent parts:

- The repository root provides the settings interface and compatible connection mode.
- `server-plugin` provides the model-list request route and is installed separately under SillyTavern's `plugins` directory.

No SillyTavern core source files need to be modified. If server plugins are disabled, connection and custom model entry still work; only the refresh-model button is unavailable.

## Provider requirements

The endpoint must accept Anthropic Messages API requests at `{baseUrl}/messages`, including the `x-api-key` and `anthropic-version` headers. OpenAI-only `/chat/completions` endpoints are not compatible with this extension.
