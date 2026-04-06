# GitHub Copilot Chat Client

A minimal desktop chat client for GitHub Copilot, built with Electron and Node.js.

Connects directly to the [GitHub Models API](https://docs.github.com/en/github-models) over HTTPS using your existing `gh` CLI token — no extra setup, no API keys, no terminal output to parse.

![GitHub Copilot Chat](https://img.shields.io/badge/GitHub-Copilot-238636?style=flat&logo=github)
![Electron](https://img.shields.io/badge/Electron-34-47848f?style=flat&logo=electron)
![Node.js](https://img.shields.io/badge/Node.js-18+-339933?style=flat&logo=node.js)

---

## How it works

1. Your `gh auth token` is used automatically — no extra credentials needed
2. Type a message and press **Enter**
3. Your message appears as a user bubble on the right
4. The full conversation history is sent to the API
5. The response streams in token-by-token as a bot bubble on the left
6. Multi-turn context is maintained for the entire session

---

## Prerequisites

- [Node.js](https://nodejs.org/) 18+
- [GitHub CLI](https://cli.github.com/) — must be authenticated (`gh auth login`)

---

## Quick start

```bash
git clone https://github.com/rod-trent/GithubCopilot.git
cd GithubCopilot
npm install
npm start
```

---

## Architecture

```
main.js          ← Electron main process
                   • Runs gh auth token on startup
                   • Makes HTTPS requests to models.inference.ai.azure.com
                   • Parses SSE stream and forwards tokens over IPC

preload.js       ← contextBridge IPC bridge
                   • Exposes a safe copilot API to the renderer
                   • No nodeIntegration — context isolation enforced

renderer/
├── index.html   ← App shell
├── styles.css   ← GitHub-themed dark UI
└── renderer.js  ← Chat logic, Markdown renderer, streaming cursor
```

**API call (simplified):**

```js
POST https://models.inference.ai.azure.com/chat/completions
Authorization: Bearer <gh auth token>
Content-Type: application/json

{
  "model": "gpt-4o",
  "messages": [ ...conversationHistory ],
  "stream": true
}
```

Responses come back as Server-Sent Events (`data: {...}\n\n`). Each frame is parsed for `choices[0].delta.content` and forwarded to the renderer as it arrives.

---

## Supported models

Use the model selector in the top-right corner to switch models without restarting:

| Model | Notes |
|---|---|
| `gpt-4o` | Default — fast, capable |
| `gpt-4o-mini` | Lighter weight |
| `o1` / `o1-mini` | Reasoning models |
| `o3-mini` | Latest reasoning model |
| `Phi-4` / `Phi-4-mini` | Microsoft small models |
| `Meta-Llama-3.1-405B` | Large open model |
| `Meta-Llama-3.3-70B` | Efficient open model |
| `Mistral-large` | Mistral flagship |
| `DeepSeek-R1` / `DeepSeek-V3` | DeepSeek models |

All models are served through the same GitHub Models endpoint with the same token.

---

## Features

- **Streaming responses** — tokens appear as they arrive, with a blinking cursor
- **Markdown rendering** — code blocks, bold/italic, headings, lists, and links rendered inline
- **Multi-turn context** — full conversation history sent on every request
- **Model switcher** — change models mid-conversation from the dropdown
- **Clear button** — start a fresh session without restarting
- **No external dependencies** — only Electron; all rendering is vanilla JS

---

## Project structure

```
GithubCopilot/
├── main.js
├── preload.js
├── package.json
├── README.md
└── renderer/
    ├── index.html
    ├── styles.css
    └── renderer.js
```

---

## License

MIT
