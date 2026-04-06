// ── State ─────────────────────────────────────────────────────────────────────
/** @type {{ role: 'user'|'assistant', content: string }[]} */
const history = [];
let streaming = false;

// ── DOM refs ──────────────────────────────────────────────────────────────────
const messagesEl  = document.getElementById('messages');
const inputEl     = document.getElementById('input');
const sendBtn     = document.getElementById('send-btn');
const clearBtn    = document.getElementById('clear-btn');
const modelSelect = document.getElementById('model-select');
const emptyState  = document.getElementById('empty-state');
const tokenBanner = document.getElementById('token-banner');

// ── Init ──────────────────────────────────────────────────────────────────────
window.copilot.getTokenStatus().then((status) => {
  if (status !== 'ok') tokenBanner.classList.remove('hidden');
});

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Auto-grow textarea up to its CSS max-height */
function autoResize() {
  inputEl.style.height = 'auto';
  inputEl.style.height = inputEl.scrollHeight + 'px';
}

/** Escape HTML to safely set text content */
function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Very lightweight Markdown → HTML renderer.
 * Handles: fenced code blocks, inline code, bold, italic, headings,
 * unordered/ordered lists, horizontal rules, links, and paragraphs.
 */
function renderMarkdown(text) {
  const lines = text.split('\n');
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    if (/^```/.test(line)) {
      const lang = line.slice(3).trim();
      const codeLines = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) {
        codeLines.push(escapeHtml(lines[i]));
        i++;
      }
      out.push(`<pre><code class="lang-${escapeHtml(lang)}">${codeLines.join('\n')}</code></pre>`);
      i++;
      continue;
    }

    // Heading
    const hMatch = line.match(/^(#{1,3})\s+(.*)/);
    if (hMatch) {
      const level = hMatch[1].length;
      out.push(`<h${level}>${inlineRender(hMatch[2])}</h${level}>`);
      i++;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
      out.push('<hr>');
      i++;
      continue;
    }

    // Unordered list
    if (/^[-*+]\s/.test(line)) {
      out.push('<ul>');
      while (i < lines.length && /^[-*+]\s/.test(lines[i])) {
        out.push(`<li>${inlineRender(lines[i].replace(/^[-*+]\s/, ''))}</li>`);
        i++;
      }
      out.push('</ul>');
      continue;
    }

    // Ordered list
    if (/^\d+\.\s/.test(line)) {
      out.push('<ol>');
      while (i < lines.length && /^\d+\.\s/.test(lines[i])) {
        out.push(`<li>${inlineRender(lines[i].replace(/^\d+\.\s/, ''))}</li>`);
        i++;
      }
      out.push('</ol>');
      continue;
    }

    // Blank line
    if (line.trim() === '') {
      i++;
      continue;
    }

    // Paragraph
    const paraLines = [];
    while (i < lines.length && lines[i].trim() !== '' && !/^(```|#{1,3}\s|[-*+]\s|\d+\.\s)/.test(lines[i])) {
      paraLines.push(lines[i]);
      i++;
    }
    if (paraLines.length) {
      out.push(`<p>${inlineRender(paraLines.join(' '))}</p>`);
    }
  }

  return out.join('\n');
}

/** Render inline markdown: code, bold, italic, links */
function inlineRender(text) {
  return escapeHtml(text)
    // inline code (must run first so other rules don't match inside backticks)
    .replace(/`([^`]+)`/g, (_, c) => `<code>${c}</code>`)
    // bold + italic
    .replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>')
    // bold
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    // italic
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    // links
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
}

/** Scroll messages to bottom */
function scrollDown() {
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

/** Show/hide the empty state placeholder */
function syncEmptyState() {
  if (history.length === 0) {
    emptyState.classList.remove('hidden');
  } else {
    emptyState.classList.add('hidden');
  }
}

// ── Message creation ──────────────────────────────────────────────────────────

function appendUserBubble(text) {
  const row = document.createElement('div');
  row.className = 'msg-row user';
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.innerHTML = `<p>${escapeHtml(text).replace(/\n/g, '<br>')}</p>`;
  row.appendChild(bubble);
  messagesEl.appendChild(row);
  scrollDown();
}

/** Returns { row, bubble, cursor } so we can stream into it */
function appendBotBubble() {
  const row = document.createElement('div');
  row.className = 'msg-row bot';

  const bubble = document.createElement('div');
  bubble.className = 'bubble';

  // Typing indicator while waiting for first token
  bubble.innerHTML = `<div class="typing"><span></span><span></span><span></span></div>`;

  const cursor = document.createElement('span');
  cursor.className = 'cursor';

  row.appendChild(bubble);
  messagesEl.appendChild(row);
  scrollDown();
  return { row, bubble, cursor };
}

function appendErrorBubble(msg) {
  const row = document.createElement('div');
  row.className = 'msg-row error';
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.textContent = msg;
  row.appendChild(bubble);
  messagesEl.appendChild(row);
  scrollDown();
}

// ── Send ──────────────────────────────────────────────────────────────────────

function sendMessage() {
  const text = inputEl.value.trim();
  if (!text || streaming) return;

  // Reset input
  inputEl.value = '';
  inputEl.style.height = 'auto';
  sendBtn.disabled = true;

  // Add to history + UI
  history.push({ role: 'user', content: text });
  syncEmptyState();
  appendUserBubble(text);

  // Prepare bot bubble
  const { bubble, cursor } = appendBotBubble();
  let rawTokens = '';
  let firstToken = true;
  streaming = true;

  // Attach stream listeners
  window.copilot.removeAll();

  window.copilot.onToken((token) => {
    if (firstToken) {
      bubble.innerHTML = '';
      bubble.appendChild(cursor);
      firstToken = false;
    }
    rawTokens += token;

    // Re-render markdown from full accumulated text
    bubble.innerHTML = renderMarkdown(rawTokens);
    bubble.appendChild(cursor);
    scrollDown();
  });

  window.copilot.onDone(() => {
    cursor.remove();
    streaming = false;
    sendBtn.disabled = inputEl.value.trim() === '';

    if (rawTokens) {
      history.push({ role: 'assistant', content: rawTokens });
    }

    // Final render (cleans up cursor artefacts)
    bubble.innerHTML = renderMarkdown(rawTokens);
    scrollDown();
  });

  window.copilot.onError((msg) => {
    bubble.remove();
    // Remove the last row if it's empty
    const rows = messagesEl.querySelectorAll('.msg-row.bot');
    rows.forEach((r) => { if (!r.querySelector('.bubble')?.textContent) r.remove(); });

    appendErrorBubble('Error: ' + msg);
    streaming = false;
    sendBtn.disabled = inputEl.value.trim() === '';
  });

  // Fire request
  window.copilot.send(history, modelSelect.value);
}

// ── Event listeners ───────────────────────────────────────────────────────────

inputEl.addEventListener('input', () => {
  autoResize();
  sendBtn.disabled = inputEl.value.trim() === '' || streaming;
});

inputEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    if (!sendBtn.disabled) sendMessage();
  }
});

sendBtn.addEventListener('click', sendMessage);

clearBtn.addEventListener('click', () => {
  if (streaming) return;
  history.length = 0;
  messagesEl.innerHTML = '';
  syncEmptyState();
});

// ── Bootstrap ─────────────────────────────────────────────────────────────────
syncEmptyState();
inputEl.focus();
