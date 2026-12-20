// ---- "Ask Claude": the prompt bar's and the chat panel's link to an AI provider ----
// The page sends the instruction and the text to change (or a chat question); a provider streams
// the answer back. Nothing here touches the document on disk: the answer goes back to the page,
// which shows it as a suggestion to accept or reject, or as a chat answer.
//
// Providers: the Claude Code CLI (claude -p) for now. Each is { id, label, find(), run() }, so
// another (e.g. a local model through Ollama) can be added beside it later.
//
// The user's own standing instructions (e.g. "use British spelling") are in
// %APPDATA%\PageSmithMD\claude-instructions.md and go with every request.

const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const EDIT_PROMPT = [
  'You are the writing assistant inside PageSmithMD, a Markdown editor.',
  'You are given an instruction and a piece of Markdown to change (inside <text>). You may also be given',
  'the whole document (inside <document>) so you know the context: never change or repeat anything outside <text>.',
  'Reply with ONLY the new Markdown that will replace <text>: no explanation, no preamble, no comments,',
  'and do not wrap it in a code fence or in <text> tags.',
  'Keep the Markdown syntax, headings, links, pictures, line breaks and spacing that the instruction does not ask you to change.',
  'Write in the same language and spelling (e.g. British or American English) as the text unless asked otherwise.',
  'If the instruction is a question about the text rather than a change, answer it briefly in Markdown instead.',
  'If <user_instructions> is given, always follow it: it is the user\'s standing preferences and wins over the defaults above.',
].join(' ');

const CHAT_PROMPT = [
  'You are the assistant in the chat panel of PageSmithMD, a Markdown editor.',
  'Answer the user\'s latest question (inside <question>) helpfully and concisely, in Markdown.',
  'Earlier messages of this chat, if any, are inside <conversation>. The document the user is writing may be given inside <document>:',
  'use it when the question is about it, but do not repeat it back unless asked.',
  'The user may copy your answer into their document, so write it ready to paste: no "Sure!" or "Here is…" preamble and no sign-off.',
  'When you use web search or web fetch, give the links you found as Markdown links, and only give links that you actually found;',
  'never invent a URL. If you cannot search the web, say so rather than guessing links.',
  'If <user_instructions> is given, always follow it: it is the user\'s standing preferences.',
].join(' ');

const MAX_CONTEXT = 150000;     // characters of the whole document sent as context
const MAX_HISTORY = 60000;      // characters of earlier chat messages sent
const MAX_INSTRUCTIONS = 20000; // characters of the user's instructions file
const WEB_TOOLS = 'WebSearch,WebFetch';

// ---- the user's instructions file ----
const PLACEHOLDER = 'Write your instructions here, one per line.';
const INSTRUCTIONS_TEMPLATE = `# My instructions for Claude

PageSmithMD sends what is under **Instructions** with everything you ask Claude: the Ask Claude bar (Ctrl+J) and the chat panel (Ctrl+Shift+J). Save this file (Ctrl+S) and the next request uses it. Nothing else in this file is sent.

## Instructions

- ${PLACEHOLDER}

## Ideas (not sent)

Copy any you like into the list above:

- Use British spelling (colour, organise, centre).
- Don't use em dashes (—). Use commas, brackets or a full stop instead.
- Keep a friendly, plain-English tone and avoid jargon.
- Use sentence case for headings.
`;

function instructionsFile(app) {
  return path.join(app.getPath('userData'), 'claude-instructions.md');
}
// make the file the first time it is asked for, and give its path
function ensureInstructions(app) {
  const f = instructionsFile(app);
  if (!fs.existsSync(f)) {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, INSTRUCTIONS_TEMPLATE, 'utf8');
  }
  return f;
}
// what to send: the "## Instructions" section if the file has one (else the whole file), without
// <!-- comments --> or the template's placeholder; '' when there is nothing to send
function readInstructions(app) {
  let t;
  try { t = fs.readFileSync(instructionsFile(app), 'utf8'); } catch (_) { return ''; }
  t = t.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/<!--[\s\S]*?(-->|$)/g, '');
  const sec = /^#{1,6}[ \t]+(?:my[ \t]+)?instructions[ \t]*#*[ \t]*$/im.exec(t);
  if (sec) {
    const rest = t.slice(sec.index + sec[0].length);
    const level = /^#+/.exec(sec[0])[0].length;
    const next = new RegExp('^#{1,' + level + '}[ \t]', 'm').exec(rest);
    t = next ? rest.slice(0, next.index) : rest;
  } else {
    t = t.replace(/^#[ \t]*My instructions for Claude[ \t]*$/im, '');
  }
  t = t.split('\n').filter((l) => !l.includes(PLACEHOLDER)).join('\n');
  return t.replace(/\n{3,}/g, '\n\n').trim().slice(0, MAX_INSTRUCTIONS);
}

function instructionsBlock(instructions) {
  return instructions ? '<user_instructions>\n' + instructions + '\n</user_instructions>\n\n' : '';
}

function buildPrompt({ instruction, text, documentText, instructions }) {
  let p = instructionsBlock(instructions);
  if (documentText != null && documentText !== text && documentText.length <= MAX_CONTEXT) {
    p += '<document>\n' + documentText + '\n</document>\n\n';
  }
  p += '<text>\n' + text + '\n</text>\n\n<instruction>\n' + instruction + '\n</instruction>\n';
  return p;
}

// history: [{ role: 'user' | 'assistant', text }], oldest first (the latest question not included)
function buildChatPrompt({ question, history, documentText, instructions }) {
  let p = instructionsBlock(instructions);
  if (documentText != null && documentText.trim()) {
    p += documentText.length <= MAX_CONTEXT
      ? '<document>\n' + documentText + '\n</document>\n\n'
      : '<document>\n' + documentText.slice(0, MAX_CONTEXT) + '\n[… the rest of the document is left out: it is too long]\n</document>\n\n';
  }
  // the most recent messages, as many as fit
  const keep = [];
  let size = 0;
  for (const m of (Array.isArray(history) ? history : []).slice().reverse()) {
    const t = String(m && m.text || '');
    size += t.length;
    if (size > MAX_HISTORY) break;
    keep.unshift({ role: m.role === 'assistant' ? 'assistant' : 'user', text: t });
  }
  if (keep.length) {
    p += '<conversation>\n' + keep.map((m) => `<${m.role}>\n${m.text}\n</${m.role}>`).join('\n') + '\n</conversation>\n\n';
  }
  p += '<question>\n' + question + '\n</question>\n';
  return p;
}

// ---- Claude Code CLI ----
// Looked for in: the path in settings.json ("claudePath"), PATH, then the usual install folders.
function whereAll(name) {
  try {
    return execFileSync('where.exe', [name], { encoding: 'utf8', windowsHide: true, timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] })
      .split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  } catch (_) { return []; }
}
function findClaude(settings) {
  const home = process.env.USERPROFILE || process.env.HOME || '';
  const list = [];
  if (settings.claudePath) list.push(settings.claudePath);
  if (process.platform === 'win32') {
    list.push(...whereAll('claude.exe'), ...whereAll('claude.cmd'));
    list.push(path.join(home, '.local', 'bin', 'claude.exe'));
    if (process.env.APPDATA) list.push(path.join(process.env.APPDATA, 'npm', 'claude.cmd'));
  } else {
    list.push(path.join(home, '.local', 'bin', 'claude'), '/usr/local/bin/claude', '/opt/homebrew/bin/claude');
  }
  return list.find((p) => { try { return fs.statSync(p).isFile(); } catch (_) { return false; } }) || null;
}

// web: let it use web search and web fetch (chat only); otherwise no tools at all
function runClaude({ exe, prompt, system, web, model, cwd, onText, onTool, onDone }) {
  const args = [
    '-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
    // no tools that could read or change files or run commands: only text, plus web search in chat
    '--tools', web ? WEB_TOOLS : '',
    ...(web ? ['--allowedTools', WEB_TOOLS] : []),
    '--no-session-persistence', '--strict-mcp-config', '--setting-sources', 'user',
    '--system-prompt', system,
  ];
  if (model) args.push('--model', model);
  // Leave out a Claude Code session's own settings (set when PageSmithMD was started from inside
  // Claude Code or the Claude app): with them, claude expects that session to sign it in.
  const env = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (/^CLAUDE/i.test(k) && k.toUpperCase() !== 'CLAUDE_CONFIG_DIR') continue;
    env[k] = v;
  }
  delete env.ELECTRON_RUN_AS_NODE;

  let child;
  const isCmd = /\.(cmd|bat)$/i.test(exe);
  try {
    if (isCmd) {
      // a .cmd (npm install) has to go through cmd.exe; the arguments here are all fixed text
      const q = (a) => (a === '' ? '""' : /[\s"&|<>^,]/.test(a) ? '"' + a.replace(/"/g, '""') + '"' : a);
      child = spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', '"' + [exe, ...args].map(q).join(' ') + '"'],
        { cwd, env, windowsHide: true, windowsVerbatimArguments: true });
    } else {
      child = spawn(exe, args, { cwd, env, windowsHide: true });
    }
  } catch (err) {
    onDone({ error: 'Could not start Claude: ' + err.message });
    return () => {};
  }

  let buf = '';
  let stderr = '';
  let got = '';
  let usedModel = null;
  let finished = false;
  const finish = (r) => { if (!finished) { finished = true; onDone({ model: usedModel, ...r }); } };

  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      let j;
      try { j = JSON.parse(line); } catch (_) { continue; }
      const ev = j.event;
      if (j.type === 'system' && j.subtype === 'init' && j.model) {
        usedModel = j.model;
      } else if (j.type === 'stream_event' && ev && ev.type === 'content_block_delta' && ev.delta && ev.delta.type === 'text_delta') {
        got += ev.delta.text;
        onText(ev.delta.text);
      } else if (j.type === 'stream_event' && ev && ev.type === 'content_block_start' && ev.content_block &&
                 /tool_use$/.test(ev.content_block.type || '')) {
        if (onTool) onTool(ev.content_block.name || 'tool');
        // the words before a search ("Let me look that up") aren't part of the answer
        if (got && !/\n\n$/.test(got)) { got += '\n\n'; onText('\n\n'); }
      } else if (j.type === 'result') {
        if (j.is_error) finish({ error: String(j.result || (j.errors && j.errors.join('\n')) || 'Claude reported an error') });
        else finish({ text: typeof j.result === 'string' && j.result ? j.result : got });
      }
    }
  });
  child.stderr.on('data', (d) => { stderr = (stderr + d).slice(-4000); });
  child.on('error', (err) => finish({ error: 'Could not start Claude: ' + err.message }));
  child.on('close', (code) => {
    if (code === 0 && got) finish({ text: got });
    else finish({ error: (stderr.trim() || `Claude stopped (exit code ${code})`) });
  });
  child.stdin.on('error', () => {});
  child.stdin.end(prompt);

  return () => {
    finished = true;
    if (child.exitCode != null) return;
    // a .cmd leaves claude running under cmd.exe, so stop the whole tree
    if (process.platform === 'win32') {
      try { spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }); } catch (_) { child.kill(); }
    } else child.kill();
  };
}

const providers = {
  claude: {
    id: 'claude',
    label: 'Claude',
    find: (settings) => findClaude(settings),
    run: (o) => runClaude(o),
  },
};

// model names the page may set: a short name ("sonnet") or a full one ("claude-sonnet-5-5")
const validModel = (m) => typeof m === 'string' && /^[A-Za-z0-9][A-Za-z0-9._\-[\]]{0,79}$/.test(m);

function register({ ipcMain, app, settings, saveSettings }) {
  const running = new Map(); // `${webContents id}:${request id}` -> stop()
  const workDir = path.join(app.getPath('userData'), 'ai'); // an empty folder to run in
  const provider = () => providers[settings.aiProvider] || providers.claude;

  ipcMain.handle('ai-check', () => {
    const p = provider();
    const exe = p.find(settings);
    return { provider: p.id, label: p.label, found: !!exe, path: exe };
  });

  ipcMain.on('ai-set-model', (_e, m) => {
    settings.aiModel = validModel(m) ? m : null;
    if (saveSettings) saveSettings();
  });

  // req: { id, kind: 'edit', instruction, text, documentText } or
  //      { id, kind: 'chat', question, history, documentText, web }
  ipcMain.on('ai-run', (e, req) => {
    const sender = e.sender;
    const key = sender.id + ':' + req.id;
    const send = (msg) => { if (!sender.isDestroyed()) sender.send('ai-event', { id: req.id, ...msg }); };
    const p = provider();
    const exe = p.find(settings);
    if (!exe) { send({ type: 'done', error: 'not-found' }); return; }
    try { fs.mkdirSync(workDir, { recursive: true }); } catch (_) { /* spawn reports it */ }
    const instructions = readInstructions(app);
    const documentText = req.documentText == null ? null : String(req.documentText);
    const chat = req.kind === 'chat';
    const prompt = chat
      ? buildChatPrompt({ question: String(req.question || ''), history: req.history, documentText, instructions })
      : buildPrompt({ instruction: String(req.instruction || ''), text: String(req.text || ''), documentText, instructions });
    const stop = p.run({
      exe,
      prompt,
      system: chat ? CHAT_PROMPT : EDIT_PROMPT,
      web: chat && !!req.web,
      model: validModel(settings.aiModel) ? settings.aiModel : null,
      cwd: workDir,
      onText: (t) => send({ type: 'text', text: t }),
      onTool: (name) => send({ type: 'tool', name }),
      onDone: (r) => { running.delete(key); send({ type: 'done', instructions: !!instructions, ...r }); },
    });
    running.set(key, stop);
  });

  ipcMain.on('ai-stop', (e, id) => {
    const key = e.sender.id + ':' + id;
    const stop = running.get(key);
    if (stop) { running.delete(key); stop(); }
  });

  app.on('will-quit', () => { for (const stop of running.values()) stop(); running.clear(); });
}

module.exports = { register, buildPrompt, buildChatPrompt, ensureInstructions, readInstructions, instructionsFile };
