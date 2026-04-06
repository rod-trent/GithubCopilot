const { app, BrowserWindow, ipcMain } = require('electron');
const https = require('https');
const { execSync } = require('child_process');
const path = require('path');

let mainWindow;
let githubToken;

function getGithubToken() {
  try {
    return execSync('gh auth token', { encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 960,
    height: 720,
    minWidth: 640,
    minHeight: 480,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    backgroundColor: '#0d1117',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    title: 'GitHub Copilot Chat',
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(() => {
  githubToken = getGithubToken();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// ── IPC: send chat ────────────────────────────────────────────────────────────

ipcMain.on('chat-send', (event, { messages, model }) => {
  if (!githubToken) {
    event.sender.send('chat-error', 'No GitHub token found. Run: gh auth login');
    return;
  }

  const body = JSON.stringify({
    model: model || 'gpt-4o',
    messages,
    stream: true,
    temperature: 0.7,
    max_tokens: 4096,
  });

  const options = {
    hostname: 'models.inference.ai.azure.com',
    path: '/chat/completions',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${githubToken}`,
      'Content-Length': Buffer.byteLength(body),
    },
  };

  const req = https.request(options, (res) => {
    if (res.statusCode !== 200) {
      let errBody = '';
      res.on('data', (chunk) => { errBody += chunk.toString(); });
      res.on('end', () => {
        let msg = `API error ${res.statusCode}`;
        try {
          const parsed = JSON.parse(errBody);
          msg += ': ' + (parsed.error?.message || errBody);
        } catch {
          msg += ': ' + errBody;
        }
        event.sender.send('chat-error', msg);
      });
      return;
    }

    let buffer = '';

    res.on('data', (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop(); // hold back any incomplete trailing line

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;

        const payload = trimmed.slice(5).trim();
        if (payload === '[DONE]') {
          event.sender.send('chat-done');
          return;
        }

        try {
          const json = JSON.parse(payload);
          const delta = json.choices?.[0]?.delta?.content;
          if (delta) event.sender.send('chat-token', delta);
        } catch {
          // skip malformed SSE frames
        }
      }
    });

    res.on('end', () => {
      event.sender.send('chat-done');
    });
  });

  req.on('error', (err) => {
    event.sender.send('chat-error', err.message);
  });

  req.write(body);
  req.end();
});

// ── IPC: token status ─────────────────────────────────────────────────────────

ipcMain.handle('get-token-status', () => {
  return githubToken ? 'ok' : 'missing';
});
