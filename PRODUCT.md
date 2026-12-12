# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary: working Ansible engineers debugging real repositories. They are trying to answer concrete questions without running anything: which value does this variable end up with on this host and why, what order do these roles and includes run in, which tasks will a `when:` skip, which hosts does this `--limit` hit, what does this Jinja2 expression evaluate to. They often have a large repo (roles, collections, group_vars, host_vars, many playbooks) open next to a terminal.

Secondary: people learning Ansible, who benefit from the plain-English task explanations.

## Product Purpose

Read Ansible YAML statically and show what it will do. Success is an engineer getting the answer they came for (a variable's winning source, the run order, the hosts matched) faster than trial runs with `ansible-playbook -vvv`, and trusting it.

## Positioning

Runs entirely in the browser and never sends the user's content anywhere, so it is safe for sensitive configs and works offline. Handles everything from a single task to a whole repository, including collections, role dependencies, import_playbook and `-e` layering. Can overlay a real run log (ansible-playbook or AWX stdout) onto the static reading.

## Operating Context

- Input arrives by paste, file/folder/zip open, or drag and drop.
- Users compare against their editor and terminal; file paths and line numbers must be exact.
- Work is saved in the browser; sharing encodes content into the link fragment.
- Deployed at ansible101.com; open source at github.com/aogunwoolu/ansible101.

## Capabilities and Constraints

- Modes: playbook (flow, explanation, variables), single task, Jinja2 expression, inventory and `--limit` tester.
- Variable resolution follows Ansible's 22-level precedence, per host, including `-e @file` and `key=value`.
- Must scale from one task to repositories with thousands of tasks.
- No backend. The app makes no external requests at runtime (editor and fonts are bundled). The hosted site adds Cloudflare's cookie-free page counter, which sends only the path and referrer with `#` and `?` stripped; no user content.
- Static analysis: facts, registered results and dynamic inventory are mocked by the user.

## Brand Commitments

- Name: Ansible101. Not affiliated with Red Hat; the trademark notice must stay.
- Voice: plain, direct, specific. No marketing language.

## Evidence on Hand

- Example projects for testing live in `examples/` (gitignored, local only).
- Community feedback: a Reddit thread asking for full-project precedence with collections and `-e`, exact file and line for winning values, run-log overlays, and compliance (client-side only). No testimonials or usage numbers exist; do not invent any.

## Product Principles

1. Exact over approximate: every value points at the file and line it came from.
2. Scale without ceremony: a one-line task and a 2,000-task repo both open instantly and stay readable.
3. Nothing the user pastes, opens or shares leaves the browser.
4. Say plainly when something is a static guess rather than a fact.

## Accessibility & Inclusion

Keyboard navigable, visible focus, WCAG AA contrast, respects reduced motion.
