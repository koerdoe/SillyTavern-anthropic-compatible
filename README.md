# Anthropic Compatible

English | [简体中文](README.zh-CN.md)

Adds **Anthropic Compatible** as a separate Chat Completion Source in SillyTavern.

The new source uses SillyTavern's native Claude request path internally. This preserves Anthropic message conversion, Claude presets, prompt caching, thinking, tool calling, tokenization, streaming, assistant prefill, and stopping strings while keeping the official Claude source and compatible connection settings separate.

## Installation

Install the frontend extension through SillyTavern's **Extensions > Install extension** dialog:

```text
https://github.com/koerdoe/SillyTavern-anthropic-compatible
```

To enable model fetching and additional parameters, install the same Git repository as a SillyTavern server plugin. From the SillyTavern directory, run:

```sh
git clone https://github.com/koerdoe/SillyTavern-anthropic-compatible.git plugins/anthropic-compatible
```

The repository root is both a frontend extension and a valid server plugin package. SillyTavern loads `server-plugin/index.js` through the root `package.json` when the repository is installed under `plugins/anthropic-compatible`.

Then set `enableServerPlugins: true` in SillyTavern's `config.yaml` and restart SillyTavern. Custom model entry and ordinary compatible requests work without the server plugin. Model fetching and requests with additional parameters require it.

### Server deployment notes

The server plugin must be installed on the same machine and in the same SillyTavern directory as the running `server.js`. SillyTavern intentionally keeps frontend extensions and server plugins in separate directories: the in-app Git installer installs the frontend copy, while the command above installs the server copy from the same repository. No file copying or separate server-plugin repository is required.

For Linux control panels such as aaPanel/BT Panel, use the SillyTavern directory as the working directory and start the existing installation with either:

```sh
/absolute/path/to/node server.js
```

or, when npm is available to the panel service:

```sh
/absolute/path/to/npm start
```

Using absolute paths avoids differences between the interactive SSH shell and the control panel's restricted `PATH`. Running `npm` is not required on every start when dependencies are already installed; SillyTavern itself and this plugin can be started directly with Node.js.

After restarting, open `/api/plugins/anthropic-compatible/status` on the same SillyTavern origin. A JSON response containing `"enabled": true` confirms that the server plugin loaded. A `404 Not Found` means the running process did not load the plugin; recheck the server-side directory, `enableServerPlugins`, the working directory, and whether the old process was actually replaced.

## Usage

1. Select **Chat Completion** as the API.
2. Choose **Anthropic Compatible** under **Chat Completion Source**.
3. Enter the provider base URL without `/messages`, for example `https://provider.example/v1`.
4. Enter the provider API key and use the refresh button to fetch models from `{baseUrl}/models`.
5. Pick a fetched model or type any custom model ID in the same field.
6. Click SillyTavern's normal **Connect** button.

Use **Additional Parameters** to customize the final Anthropic Messages API request with the same YAML formats as SillyTavern's Custom (OpenAI-compatible) source:

- **Include Body Parameters** adds or overrides top-level request body fields.
- **Exclude Body Parameters** removes top-level request body fields.
- **Include Request Headers** adds or overrides upstream request headers.

When all three fields are empty, requests continue to go directly to the configured provider. When any field is configured, the native Claude request is sent through the server plugin's localhost-only proxy so the parameters can be applied after SillyTavern performs its Anthropic message conversion. Hop-by-hop headers such as `Host` and `Content-Length` are ignored.

Compatible connection settings are stored independently by the extension. Selecting the official **Claude** source restores the previous native Claude endpoint, proxy password, and model.

The feature is split into two independent parts:

- The repository root provides the settings interface and compatible connection mode.
- `server-plugin` provides model discovery and the localhost-only additional-parameters proxy. The repository root package exposes it when the same Git URL is cloned under SillyTavern's `plugins` directory.

No SillyTavern core source files need to be modified. If server plugins are disabled, direct connection and custom model entry still work; model fetching and additional parameters are unavailable.

## Provider requirements

The endpoint must accept Anthropic Messages API requests at `{baseUrl}/messages`, including the `x-api-key` and `anthropic-version` headers. OpenAI-only `/chat/completions` endpoints are not compatible with this extension.
