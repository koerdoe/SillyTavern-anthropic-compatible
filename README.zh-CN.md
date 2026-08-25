# Anthropic Compatible

[English](README.md) | 简体中文

在 SillyTavern 中新增一个独立的聊天补全来源 **Anthropic Compatible**（Anthropic 兼容）。

该来源内部复用 SillyTavern 原生的 Claude 请求链路，因此完整保留了 Anthropic 消息转换、Claude 预设、提示词缓存、思考（thinking）、工具调用、分词、流式传输、助手预填充（assistant prefill）以及停止词等能力，同时又与官方 Claude 来源和其连接设置彼此独立、互不干扰。

## 安装

在 SillyTavern 的 **扩展 > 安装扩展** 对话框中安装前端扩展：

```text
https://github.com/koerdoe/SillyTavern-anthropic-compatible
```

若要启用拉取模型和附加参数功能，请把同一个 Git 仓库再作为 SillyTavern 的服务端插件安装一次。在 SillyTavern 目录下执行：

```sh
git clone https://github.com/koerdoe/SillyTavern-anthropic-compatible.git plugins/anthropic-compatible
```

这个仓库的根目录既是前端扩展，本身也是一个合法的服务端插件包。当仓库被安装到 `plugins/anthropic-compatible` 后，SillyTavern 会通过根目录的 `package.json` 加载 `server-plugin/index.js`。

随后在 SillyTavern 的 `config.yaml` 中设置 `enableServerPlugins: true` 并重启 SillyTavern。不安装服务端插件时，手动输入模型和普通的兼容请求依然可用；拉取模型和带附加参数的请求则需要服务端插件。

### 服务器部署说明

服务端插件必须安装在与运行中的 `server.js` 相同的机器、相同的 SillyTavern 目录下。SillyTavern 有意把前端扩展和服务端插件放在不同目录：应用内的 Git 安装器负责安装前端副本，而上面的命令负责从同一个仓库安装服务端副本。无需复制文件，也不需要单独的服务端插件仓库。

对于宝塔面板（aaPanel/BT Panel）之类的 Linux 控制面板，请把 SillyTavern 目录设为工作目录，并用下面两种方式之一启动现有安装：

```sh
/绝对路径/node server.js
```

或者，当面板服务能够使用 npm 时：

```sh
/绝对路径/npm start
```

使用绝对路径可以避免交互式 SSH 终端与控制面板受限 `PATH` 之间的差异。依赖已经安装好之后，并不需要每次启动都运行 `npm`；SillyTavern 本体和本插件都可以直接用 Node.js 启动。

重启后，在同一个 SillyTavern 源站访问 `/api/plugins/anthropic-compatible/status`。返回包含 `"enabled": true` 的 JSON 即表示服务端插件已加载。返回 `404 Not Found` 则说明当前运行的进程没有加载该插件；请重新检查服务端目录、`enableServerPlugins`、工作目录，以及旧进程是否真的被替换掉了。

## 使用方法

1. 将 API 选择为 **聊天补全（Chat Completion）**。
2. 在 **聊天补全来源（Chat Completion Source）** 中选择 **Anthropic Compatible**。
3. 填写不带 `/messages` 的服务商基础地址（Base URL），例如 `https://provider.example/v1`。
4. 填写服务商的 API Key，并点击刷新按钮，从 `{baseUrl}/models` 拉取模型列表。
5. 在同一个输入框里选择拉取到的模型，或手动输入任意自定义模型 ID。
6. 点击 SillyTavern 常规的 **连接（Connect）** 按钮。

使用 **附加参数（Additional Parameters）** 可以用与 SillyTavern 自定义（OpenAI 兼容）来源相同的 YAML 格式，定制最终发往 Anthropic Messages API 的请求：

- **Include Body Parameters（追加请求体参数）**：添加或覆盖请求体顶层字段。
- **Exclude Body Parameters（排除请求体参数）**：删除请求体顶层字段。
- **Include Request Headers（追加请求头）**：添加或覆盖上游请求头。

当这三项都为空时，请求会继续直接发往配置的服务商。当任意一项被填写时，原生 Claude 请求会改走服务端插件仅限本机（localhost）的代理，以便在 SillyTavern 完成 Anthropic 消息转换之后再套用这些参数。像 `Host`、`Content-Length` 这类逐跳（hop-by-hop）请求头会被忽略。

兼容来源的连接设置由本扩展独立保存。切换回官方 **Claude** 来源时，会恢复此前原生 Claude 的接口地址、代理密码和模型。

本功能拆分为两个相互独立的部分：

- 仓库根目录提供设置界面和兼容连接模式。
- `server-plugin` 提供模型发现，以及仅限本机的附加参数代理。当同一个 Git 地址被克隆到 SillyTavern 的 `plugins` 目录下时，由仓库根目录的包对外暴露该服务端插件。

无需修改 SillyTavern 的任何核心源码。若服务端插件被禁用，直接连接和手动输入模型仍可正常工作，只是无法拉取模型和使用附加参数。

## 服务商要求

接口必须能在 `{baseUrl}/messages` 处接收 Anthropic Messages API 请求，并支持 `x-api-key` 和 `anthropic-version` 请求头。仅支持 OpenAI 的 `/chat/completions` 接口与本扩展不兼容。
