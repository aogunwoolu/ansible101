---
name: Ansible101
description: Terminal wayfinding for Ansible runs. Sign blue marks where you are; everything else is quiet.
colors:
  ground: "#EDEDE9"
  panel: "#FFFFFF"
  panel-2: "#F6F6F3"
  ink: "#121212"
  ink-2: "#42423E"
  ink-3: "#686862"
  line: "#D6D6D0"
  line-2: "#B2B2AB"
  sign: "#121212"
  sign-ink: "#FFFFFF"
  sign-ink-2: "#B2B2AC"
  signal: "#0057B8"
  signal-hover: "#00489C"
  on-signal: "#FFFFFF"
  signal-soft: "#DCE8F8"
  signal-ink: "#004AA0"
  ok: "#1E7834"
  changed: "#C44200"
  failed: "#BE1E1E"
  skipped: "#787872"
  dark-ground: "#141413"
  dark-panel: "#1E1E1D"
  dark-ink: "#ECECE7"
  dark-signal: "#185EBC"
  dark-signal-ink: "#84B4F6"
typography:
  display:
    fontFamily: "Atkinson Hyperlegible, system-ui, sans-serif"
    fontSize: "76px"
    fontWeight: 700
    lineHeight: 0.98
    letterSpacing: "-0.02em"
  band-number:
    fontFamily: "Atkinson Hyperlegible, system-ui, sans-serif"
    fontSize: "40px"
    fontWeight: 700
    lineHeight: 1
  heading:
    fontFamily: "Atkinson Hyperlegible, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 700
    lineHeight: 1.3
  body:
    fontFamily: "Atkinson Hyperlegible, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Atkinson Hyperlegible, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 700
    lineHeight: 1.35
  code:
    fontFamily: "JetBrains Mono, Consolas, monospace"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.55
rounded:
  sm: "2px"
  md: "3px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
components:
  top-bar:
    backgroundColor: "{colors.sign}"
    textColor: "{colors.sign-ink}"
    height: "48px"
  location-band:
    backgroundColor: "{colors.signal}"
    textColor: "{colors.on-signal}"
    height: "64px"
  pictogram:
    backgroundColor: "{colors.sign}"
    textColor: "{colors.sign-ink}"
    rounded: "{rounded.sm}"
    size: "28px"
  button-primary:
    backgroundColor: "{colors.signal}"
    textColor: "{colors.on-signal}"
    rounded: "{rounded.sm}"
    height: "36px"
  button-outline:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    height: "36px"
  row-selected:
    backgroundColor: "{colors.signal}"
    textColor: "{colors.on-signal}"
  group-header:
    backgroundColor: "{colors.sign}"
    textColor: "{colors.sign-ink}"
    rounded: "{rounded.sm}"
    height: "46px"
  status-chip:
    rounded: "{rounded.sm}"
    height: "22px"
    typography: "{typography.label}"
---

# Ansible101 design system

## Overview

An airport sign system applied to a working tool. Tracing an Ansible run is finding your gate: the black top bar holds the modes, a sign-blue location band says where you are (task 14 of 212, which file and line, what runs next), and the rest of the screen stays neutral so the path stands out. Engineers use this next to a terminal and an editor for long sessions, so density and legibility come before decoration. Light theme on a cool concourse grey is the default; a dark theme mirrors every token.

## Colors

- **Sign blue (`signal`) is reserved.** It marks the current position and the path being followed: the location band, the selected row or node, the winning variable source, the active tab underline, primary buttons. Never use it as a theme colour on headers, cards or icons.
- **Sign black (`sign`)** carries the top bar, group headers (plays, roles, blocks) and pictogram insets.
- **State colours** mean exactly one thing each and appear only on status chips and run-log results: `ok` green, `changed` orange, `failed` red, `skipped` grey. Panel headings never borrow them.
- **Orange also means "needs attention"**: a missing file, an unresolved value, a stand-in inventory. It always comes with an alert icon or words, and the message text stays `ink` so it keeps its contrast; orange is the border, tint and icon. Never use it to highlight something that is fine, such as a `when:` or a `notify` list.
- **Checks use the same two meanings.** "Will fail" is red (solid chip with a cross icon, red squiggle in the editor, red cross after the task's name in Run order); "Check" is orange (orange border and triangle icon, ink text, orange squiggle). The 2.19 help keeps its own chips: "Breaks in 2.19" solid red, "Check" dashed grey; in the editor its breaks are orange squiggles and its checks grey ones, so red squiggles only ever mean the current run will stop.
- **Solid fills have their own tokens.** `failed-fill`, `changed-fill` and `ok-fill` sit behind white text (chips, the error band) and keep 4.5:1 in both themes; `failed`, `changed` and `ok` are for text, icons and borders.
- **Values are ink.** Jinja2 results, variables and code are never syntax-coloured with state colours: green, orange and red are already taken. The editor is monochrome too: keys bold ink, strings ink-2, comments ink-3 italic.
- Text on panels uses `ink`, `ink-2`, `ink-3`; never a lighter grey than `ink-3`.

## Typography

Atkinson Hyperlegible for all UI text, bold for anything that acts as a sign (headings, row titles, buttons, labels). JetBrains Mono only for code, YAML, file paths with line numbers, module names and hostnames. Tabular figures everywhere. Labels are sentence case; no all-caps, no tracked-out eyebrows. Big numbers (task count, position) are set at 40px bold, right-aligned in the location band.

## Layout

One focus per screen; everything else is one click away. Chrome above the content stays at the top bar, the location band where it applies, and one tab row.

Playbook mode: top bar, then the view tabs, then the view. The tab row never moves: the location band sits under it, inside Run order and Graph, where position in the run is the subject (and on every tab for a YAML error); Start from lives in it. Variables and Checks have their own one-row context instead.

- **Source pane** (file tree + editor) sits at the left, keyboard-resizable. It is closed by default for a project (the engineer reads file:line here and edits in their own editor) and open for a single pasted playbook. Any file:line link opens it at that line; Ctrl+B or Cmd+B toggles it; the tab row shows "Source" when it's closed.
- **Task panel** appears only while a task is selected (Esc or its close button deselects). Below 768px it is a bottom sheet; with the source pane open below 1680px it floats over the run as a sheet, so there are never four columns.
- **Nothing takes work away for good.** Removing a file or folder, opening something over a project, replacing a task or expression, and Start over all leave a short "Undo" or "Reopen" line. An untouched example is never saved over a session, and the start page keeps the last two.
- **Run order is for one host.** `when:` is worked out with everything the picked host gets (`planFacts.js`, checked by `verify:conditions`); the host is named and picked in the toolbar and the task panel. Three answers: will run, will skip, depends (it reads something only known when it runs). Never call "depends" a skip.
- **A run log says why.** One column per host only where they fit, otherwise the worst result or one host; Next failed steps through failures, and the task panel shows the message and return code.
- **Can't read is not fine.** A file whose YAML doesn't parse is a YAML error (red, with its line), never "missing" and never counted as checked. An undefined value says so instead of showing an empty result. Parser messages come with a plain-word hint, the lines around the mistake and a link to the page about that error (`explainErrors.js`, `ParseError.jsx`).
- **Dialogs** use `useDialogFocus`: focus moves in, stays in while modal, and goes back.
- **Phone header** is two rows: name, Share and ⋯, then the four modes by name.
- **file:line** is truncated in the middle (`PathLine`): the folders give way, `main.yml:2` always shows. A source that names a directory or an INI file resolves to the file and line that set the value.
- **Keys:** `/` finds a task or variable, Ctrl+B or Cmd+B toggles the source, arrows step the run on Run order and Graph, Esc closes. A skip link leads to the view, and the selected task is announced.
- **Inputs** (-e, registered and set_fact values, facts, test values) is one side sheet opened from the tab row, with a count when any are set. Nothing else holds inputs in playbook mode.
- **Variables:** one context row (inventory, host, compare, find, a single Filter menu). The right column shows the host (groups, plays, encrypted files, "Use in Run order") until a variable is picked, then its precedence stack.
- **Checks:** its switches (Warnings, 2.19 upgrade) are chips in the view, not in a menu. The tab is always there.
- The ⋯ menu holds app-level things only: What's new (with a dot until seen, in the button's own ink, never a state colour), the tour, Keyboard shortcuts, theme, export, feedback, About, and Start over last.

Run order: virtualised table with an overview strip. The task column is capped (600px) so module and file:line stay beside the name on wide screens; below 640px the table shows the task and its notes only. Graph: a single straight spine; groups are nested boxes; notify edges only for the selected task. Playbooks over 120 tasks open on run order with groups collapsed. Help that explains a feature stays behind a disclosure or in the tour, not open on every visit; a feature announcement never takes a band across the work.

### Reference pages (guides, filters, modules, errors)

The static pages use the same sign system, in Read mode:

- The black top bar names the sections; "Open the app" is an outline button on the bar, not a blue one.
- Every page has the blue location band. A list page shows its breadcrumb and how many items it holds; a detail page shows its breadcrumb, its position ("7 of 95 filters and tests") as the big number, and previous/next pictogram buttons with the name of the next page.
- Prose is set at 16px with a measure of 35em (the lead paragraph, 18px, at 31em): Atkinson Hyperlegible is wide, so `ch` units overshoot. Code blocks and tables keep the full column.
- A page hands over to the app once, at the end: a plain panel with one sentence and the arrow-inset button.
- Results are recorded in several ansible-core versions. A page whose results differ between versions has one version switch (a plain select in a quiet panel, under the source line); each differing result is labelled with its versions ("Result in ansible-core 2.19 to 2.22"). A page where every version agrees says so in one line instead. The choice carries from page to page. Without JavaScript every variant shows, labelled.
- "Edit and run" opens a panel built like the app's Panel (pictogram header, 2px-bordered fields that turn blue on focus), above the result recorded from Ansible.

## Elevation & Depth

Flat. Separation comes from 1px `line` borders and the black/blue/neutral contrast. Only floating things get a shadow: menus, the run-log sheet and drawers use `0 12px 28px -10px rgb(0 0 0 / .4)`. No glows, no zero-offset halos, no hard offset shadows.

## Shapes

2px corners on everything (3px at most). Status chips and buttons use 2px borders. Pictograms are squares, never circles.

## Components

- **Pictogram:** white lucide glyph on a black square. The leading mark on rows, nodes and destinations.
- **Status chip:** outline when predicted from the YAML (will run, will skip with dashed border), solid when observed from a run log (ok, changed, failed), struck through when skipped.
- **Run list row:** number, pictogram, title (struck through when a `when:` skips it), module, file:line, status. Selected row fills sign blue.
- **Group header:** black bar with a collapse chevron, kind icon, label and task count.
- **Variable trace:** numbered rows highest precedence first; the winner fills sign blue and links to its file and line.
- **Arrow-inset button:** black button with a white square holding the arrow or glyph, for the one primary action on a surface.

## Do's and Don'ts

- Do keep blue for position and selection only.
- Do show the file and line wherever a value or task is mentioned.
- Do draw the run as one straight line; never route edges across each other.
- Don't use state colours for decoration or section identity.
- Don't use monospace for prose or labels.
- Don't add cards inside cards, gradient text, glass, or decorative motion. The only motion is the location band stepping when the selection changes (and the arrow in an arrow-inset button nudging on hover).
- Don't put a coloured bar down one side of a box to mark it. Use a full border, a tint, or a leading icon.
