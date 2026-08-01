# Anthropic Compatible

Adds an **Official / Compatible** mode switch to SillyTavern's native Claude connection form.

Compatible mode still uses SillyTavern's native Claude request path. This preserves Anthropic message conversion, Claude presets, prompt caching, thinking, tool calling, tokenization, streaming, assistant prefill, and stopping strings while allowing a custom Anthropic-compatible base URL and model ID.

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

1. Select **Chat Completion** and choose **Claude** as the source.
2. In **Anthropic API mode**, select **Compatible**.
3. Enter the provider base URL without `/messages`, for example `https://provider.example/v1`.
4. Enter the provider API key and use the refresh button to fetch models from `{baseUrl}/models`.
5. Pick a fetched model or type any custom model ID in the same field.
6. Click SillyTavern's normal **Connect** button.

The API key uses SillyTavern's existing reverse-proxy password setting. Official mode clears the compatible endpoint and restores the previously selected official Claude model. The compatible key remains available when switching back, but it is ignored while no compatible endpoint is active.

The feature is split into two independent parts:

- The repository root provides the settings interface and compatible connection mode.
- `server-plugin` provides the model-list request route and is installed separately under SillyTavern's `plugins` directory.

No SillyTavern core source files need to be modified. If server plugins are disabled, connection and custom model entry still work; only the refresh-model button is unavailable.

## Provider requirements

The endpoint must accept Anthropic Messages API requests at `{baseUrl}/messages`, including the `x-api-key` and `anthropic-version` headers. OpenAI-only `/chat/completions` endpoints are not compatible with this extension.
