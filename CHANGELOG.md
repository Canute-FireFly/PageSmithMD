# Changelog

Notable changes to PageSmithMD. The format follows [Keep a Changelog](https://keepachangelog.com/),
and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- **Ask Claude** (Ctrl+J, Edit > Ask Claude…, or ✦ Ask Claude in the status bar): a prompt bar at
  the bottom of the window. Select some text (or nothing, for the whole document), type what you
  want, e.g. "make this shorter" or "fix the spelling", and press Enter. The suggestion streams in
  and is shown as a change (removed / added) to Replace, Insert after, Copy, Try again or Discard.
  Ctrl+Z straight after takes Claude's change out again. Stop (or Esc) halts it part-way.
  It uses the Claude Code command-line tool, which must be installed and signed in; Claude only
  gets the text and has no tools, so it can't read or change files. Optional `claudePath` in
  settings.json.
- **Choose the model** (Default, Fable, Opus, Sonnet, Haiku, or another by name) from a list on the
  prompt bar or the chat panel. The choice is remembered, and each answer says which model wrote it.
- **Chat with Claude** (Ctrl+Shift+J, Edit > Chat with Claude, or Chat in the status bar): a panel
  on the right for questions and answers. Follow-up questions remember the chat. Claude can search
  the web and read web pages here (only here), so it can find real articles and links. Tick
  "Use this document" to ask about what you're writing. Each answer has Copy, Add to end of
  document and Insert at cursor (after the paragraph with the cursor); Ctrl+Z takes it out again.
  The chat is cleared when PageSmithMD closes.
- **My instructions for Claude** (Edit menu): your standing preferences, such as "use British
  spelling" or "no em dashes", kept in `%APPDATA%\PageSmithMD\claude-instructions.md` and sent with
  every Ask Claude and chat request. It opens as an ordinary document; only the list under
  "Instructions" is sent.

## [0.10.0] - 2026-11-27

### Added
- Diagrams with Mermaid: ```` ```mermaid ```` blocks are drawn as flowcharts, sequence, class, state,
  ER and Gantt charts, mind maps and more, in Read, Edit and Split view. They follow the light/dark
  theme and are drawn light for printing and PDF. A mistake in a diagram shows a small error box.
- Diagram button on the toolbar: a dialog with the text on the left, a live preview on the right and
  ready-made examples to start from. Double-click a diagram to change it; clear the text to remove it.
  Saving never changes a diagram you didn't edit.
- Right-click a diagram to save it as an SVG or PNG picture.
- draw.io drawings (`.drawio.svg` / `.drawio.png`, or an SVG/PNG saved from draw.io) show like any
  picture. Double-click or right-click one to edit it in the draw.io desktop app (if installed); it
  updates here when saved there. The Diagram dialog can make a new drawing or insert one you have.
- Right-click a diagram, drawing or picture (Edit or Split view) to delete it; Ctrl+Z brings it back.
- The Image dialog has a Browse… button, and a "Copy the picture to the images folder" tick box (on
  by default). Untick it to link to the picture where it is.
- When an open document is changed by another program, PageSmithMD asks whether to reload it (with a
  warning if you have unsaved changes). A tab in the background is asked about when you next show it.
  Pictures changed on disk are reloaded when you come back to PageSmithMD.

## [0.9.0] - first public beta

### Reading and editing
- Read, Edit (type on the formatted page) and Split (Markdown and page side by side, in sync) modes.
- Tabs, drag and drop to open files, and a formatting toolbar.
- Markdown shortcuts while typing: headings, lists, tasks, quotes, rules and code blocks at the start
  of a line; bold, italic, strikethrough, code, highlight, links and maths as you close them.
- Pasted Markdown is formatted; Ctrl+Shift+V pastes plain text.
- Find and replace with match case and whole word.

### Content
- Tables with tools to add or delete rows and columns and set alignment; Tab and Enter move between cells.
- Maths with KaTeX (`$…$`, `$$…$$` and ```` ```math ```` blocks).
- GitHub-style callouts (`> [!NOTE]` and friends) and highlights.
- Paste or drop images; they're saved in an `images` folder next to the document.
- Link dialog to add, edit and remove links; paste a web address over words to link them.
- YAML front matter is shown as a panel and never changed by editing the page.
- Code highlighting, printing and PDF export.

### Workspace
- Outline sidebar with the current section highlighted, and recent files.
- Reopen last session, light/dark/follow-Windows theme and a larger menu bar that follows the theme.
- Auto-save (pauses if another program changed the file) and crash recovery for unsaved changes.

### Safety
- Links in documents never start programs or scripts; pictures, PDFs, office documents and folders
  open only after you confirm.

### Install and updates
- Update check against GitHub releases: asks before downloading, installs on restart; can be turned
  off; the portable version links to the download page.
- Windows installer (per user, no admin, .md file types, uninstall from Settings > Apps) and a portable zip.

[Unreleased]: https://github.com/Canute-FireFly/PageSmithMD/compare/v0.10.0...HEAD
[0.10.0]: https://github.com/Canute-FireFly/PageSmithMD/releases/tag/v0.10.0
[0.9.0]: https://github.com/Canute-FireFly/PageSmithMD/releases/tag/v0.9.0
