---
version: 1
slug: "src-app-jsx"
primary_target: "src/App.jsx"
related_targets: []
---

## Scope

Whole app (Operate): landing, playbook (run order, graph, variables), one task, Jinja2, inventory/--limit, about. Audience: working Ansible engineers debugging real repos, learners second.

## Direction contract

THESIS: Tracing an Ansible run is finding your gate. Sign blue marks only where you are and the path you follow; every junction says what comes next. Refuses the dark slate dashboard with a cyan accent and a floating node graph.

OWN-WORLD: Concourse grey ground #EDEDE9, panels white, sign black #121212 for the top bar and pictogram insets, sign blue #0057B8 with white type (user's choice, replacing yellow) reserved for the "you are here" band, selection and traces; pale blue #DCE8F8 for selected rows. State colours sit on top only where they mean something: ok green #2E7D32, changed orange #D84A05, failed red #C62828, skipped grey. One humanist sans (Atkinson Hyperlegible) for all UI, bold for signs, tabular figures; JetBrains Mono only for code. Square pictogram insets (white glyph on black square), 2px radius, black outlined buttons with an arrow inset.

STORY: The engineer drops a repo or pastes a task, sees exactly where they are in the run (task 14 of 212, which file and line, what runs next), follows one task or one variable through the repo, and confirms against a pasted run log.

FIRST VIEWPORT: Black 44px top bar with modes as tabs. Under it the blue location band: pictogram, current task name, file:line breadcrumb and next step, monumental "14 of 212" at right. Editor left; run order list centre (sections as black sign rows, rows with module, source file:line, state chip); right panel explains the task and traces its variables as numbered sign rows, winner in blue. Graph is a tab beside run order; playbooks under 120 tasks open on the graph (one straight spine), larger ones open on run order with groups collapsed.

FORM: Terminal Wayfinding (dealt challenger, bolder re-roll round 1), seed:444cbf4d3b0b6a22. Raises: stepped section rail sized by task count; whole-repo cell overview; one strict grid.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
