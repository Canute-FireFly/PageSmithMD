// ---- "Ask Claude": the prompt bar's link to an AI provider ----
// The page sends the instruction and the text to change; a provider streams the answer back.
// Nothing here touches the document on disk: the answer goes back to the page, which shows it
// as a suggestion to accept or reject.
//
// Providers: the Claude Code CLI (claude -p) for now. Each is { id, label, find(), run() }, so
// another (e.g. a local model through Ollama) can be added beside it later.

const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const SYSTEM_PROMPT = [
  'You are the writing assistant inside PageSmithMD, a Markdown editor.',
  'You are given an instruction and a piece of Markdown to change (inside <text>). You may also be given',
  'the whole document (inside <document>) so you know the context: never change or repeat anything outside <text>.',
  'Reply with ONLY the new Markdown that will replace <text>: no explanation, no preamble, no comments,',
  'and do not wrap it in a code fence or in <text> tags.',
  'Keep the Markdown syntax, headings, links, pictures, line breaks and spacing that the instruction does not ask you to change.',
  'Write in the same language and spelling (e.g. British or American English) as the text unless asked otherwise.',
  'If the instruction is a question about the text rather than a change, answer it briefly in Markdown instead.',
].join(' ');

const MAX_CONTEXT = 150000; // characters of the whole document sent as context

function buildPrompt({ instruction, text, documentText }) {
  let p = '';
  if (documentText != null && documentText !== text && documentText.length <= MAX_CONTEXT) {
    p += '<document>\n' + documentText + '\n</document>\n\n';
  }
  p += '<text>\n' + text + '\n</text>\n\n<instruction>\n' + instruction + '\n</instruction>\n';
  return p;
}

// ---- Claude Code CLI ----
// Looked for in: the path in settings.json ("claudePath"), PATH, then the usual install folders.
function whereAll(name) {
  try {
    return execFileSync('where.exe', [name], { encoding: 'utf8', windowsHide: true, timeout: 5000 })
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

function runClaude({ exe, prompt, model, cwd, onText, onDone }) {
  const args = [
    '-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
    '--tools', '', // no tools: it only writes text, it can't read or change files or run commands
    '--no-session-persistence', '--strict-mcp-config', '--setting-sources', 'user',
    '--system-prompt', SYSTEM_PROMPT,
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
      const q = (a) => (a === '' ? '""' : /[\s"&|<>^]/.test(a) ? '"' + a.replace(/"/g, '""') + '"' : a);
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
  let finished = false;
  const finish = (r) => { if (!finished) { finished = true; onDone(r); } };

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
      if (j.type === 'stream_event' && ev && ev.type === 'content_block_delta' && ev.delta && ev.delta.type === 'text_delta') {
        got += ev.delta.text;
        onText(ev.delta.text);
      } else if (j.type === 'result') {
        if (j.is_error) finish({ error: String(j.result || (j.errors && j.errors.join('\n')) || 'Claude reported an error') });
        else finish({ text: typeof j.result === 'string' ? j.result : got });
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

function register({ ipcMain, app, settings }) {
  const running = new Map(); // `${webContents id}:${request id}` -> stop()
  const workDir = path.join(app.getPath('userData'), 'ai'); // an empty folder to run in
  const provider = () => providers[settings.aiProvider] || providers.claude;

  ipcMain.handle('ai-check', () => {
    const p = provider();
    const exe = p.find(settings);
    return { provider: p.id, label: p.label, found: !!exe, path: exe };
  });

  ipcMain.on('ai-run', (e, req) => {
    const sender = e.sender;
    const key = sender.id + ':' + req.id;
    const send = (msg) => { if (!sender.isDestroyed()) sender.send('ai-event', { id: req.id, ...msg }); };
    const p = provider();
    const exe = p.find(settings);
    if (!exe) { send({ type: 'done', error: 'not-found' }); return; }
    try { fs.mkdirSync(workDir, { recursive: true }); } catch (_) { /* spawn reports it */ }
    const stop = p.run({
      exe,
      prompt: buildPrompt({
        instruction: String(req.instruction || ''),
        text: String(req.text || ''),
        documentText: req.documentText == null ? null : String(req.documentText),
      }),
      model: settings.aiModel || null,
      cwd: workDir,
      onText: (t) => send({ type: 'text', text: t }),
      onDone: (r) => { running.delete(key); send({ type: 'done', ...r }); },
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

module.exports = { register, buildPrompt };
