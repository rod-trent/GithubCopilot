const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('copilot', {
  send(messages, model) {
    ipcRenderer.send('chat-send', { messages, model });
  },

  onToken(cb) {
    ipcRenderer.on('chat-token', (_e, token) => cb(token));
  },

  onDone(cb) {
    ipcRenderer.on('chat-done', () => cb());
  },

  onError(cb) {
    ipcRenderer.on('chat-error', (_e, msg) => cb(msg));
  },

  removeAll() {
    ipcRenderer.removeAllListeners('chat-token');
    ipcRenderer.removeAllListeners('chat-done');
    ipcRenderer.removeAllListeners('chat-error');
  },

  async getTokenStatus() {
    return ipcRenderer.invoke('get-token-status');
  },
});
