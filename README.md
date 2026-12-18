# Ansible101

See what an Ansible playbook will do before you run it.

Paste a playbook, or open a project folder or .zip, at [ansible101.com](https://ansible101.com):

- **Run order:** every task in the order Ansible runs it (pre_tasks, roles and their dependencies, tasks, post_tasks, handlers), each with the file and line it lives in. Tasks a `when:` would skip are struck through. Thousands of tasks scroll smoothly, and an overview strip down the side lets you jump around a whole repo.
- **Graph:** the same run drawn as one straight line. Roles, includes and blocks are boxes you can collapse. Notify arrows are drawn only for the task you select, so nothing crosses.
- **Variables:** for each host in your inventory, the value every variable ends up with, the file and line that set it, and every lower-priority place it was also set. Layer `-e @file` and `-e key=value` on top, and give stand-in values to `set_fact` and `register` results.
- **Compare with a run:** paste `ansible-playbook` output (or an AWX job's stdout) and every task is marked ok, changed, failed or skipped, per host. Tasks that never ran, or that appear in the log but not in your YAML, are listed.

- **Checks:** what Ansible will stop on, and what's probably a mistake, underlined in the editor (hover for the reason and a fix), marked in Run order and listed in their own tab. Will fail: a `notify` that names no handler, a variable that isn't set for every host a play runs on, a registered result used before the task that registers it, a missing file or role. Probably a mistake: a handler nothing notifies, a definition that always loses to a higher-precedence one, a variable nothing uses, nested loops that both use `item`, two tasks with the same name, a `when` that's false for every host. Everything that will fail is confirmed against real runs of ansible-core 2.17 and 2.22, and the bundled example projects must stay quiet (`npm run verify:warnings`). It only warns about what it can see: if roles, included files, the inventory or group_vars aren't loaded, the checks they could explain are paused (the Checks tab says which, and what to add), and missing files are listed once instead of underlined. Any kind of warning can be hidden from the Checks tab. On by default; turn it off in the ⋯ menu.
- **2.19 upgrade help** (off by default; turn it on in the ⋯ menu, or open [ansible101.com/upgrade](https://ansible101.com/upgrade)): every place ansible-core 2.19 and later stop or behave differently, across the whole project: conditions that aren't true or false, `{{ }}` inside `when`/`that`, `range()` without `| list`, `stat` results read without `.stat`, `async_status` numbers used as booleans, text filters applied to lists, and `{% if %}` without `{% else %}`. Each comes with the file, line and a fix, in the Checks tab and the editor. Every rule is checked against real runs of ansible-core 2.18 and 2.19 (`npm run verify:upgrade`).

- **Secrets, by name only:** Ansible101 never decrypts or fetches a secret. Following Ansible's convention, `vault_*` names the project refers to count as set wherever an encrypted file (group_vars, host_vars, vars_files) applies, so the checks still run and a host with no encrypted file is caught. Variables shows encrypted values, values built from them, and lookups into secret stores (HashiCorp Vault, AWS Secrets Manager, Azure Key Vault and others) by where they come from, with a lock. Checked against files encrypted by the real `ansible-vault`.
- **requirements.yml:** the roles and collections it asks for, next to what the playbooks use (modules, roles, filters, tests, lookups, the `collections:` keyword) and what's in the project, in the Checks tab. A role or collection that's used but not listed gets a warning, since a fresh checkout won't have it, and a missing role that is listed says how to install it.
- **Dynamic inventories:** an `aws_ec2.yml` (or Azure, GCP, VMware, OpenStack, `constructed` and other plugin configs) is explained in plain words in Variables: what it asks for, its filters, the groups its `keyed_groups` and `groups` make, and whether the groups your plays use are among them. Add stand-in hosts to see which groups each lands in and its composed variables; this is checked against `ansible-inventory` with the built-in `constructed` plugin (`npm run verify:inventory`). Or paste real `ansible-inventory --list` output to use it as the inventory. No cloud is contacted and no credentials are asked for.

There are three smaller tools beside it:

- **One task:** paste a single task to get its arguments explained and templates rendered.
- **Jinja2:** type an expression and see the value after each filter in the chain.
- **Inventory:** build or import an inventory (INI with host ranges, YAML, or the JSON from `ansible-inventory --list`) and test `--limit` patterns against it.

## Privacy

Everything runs in the browser. Nothing you paste, open or share is uploaded: the editor and fonts are bundled, and the app itself never sends your content anywhere. Work is saved in local storage.

The hosted site at ansible101.com loads Cloudflare Web Analytics, a cookie-free counter of which pages are visited. It reports the page path and referrer only, with anything after `#` or `?` removed, so shared content in links is never included. Running it locally or self-hosting has no analytics at all.

**Send feedback** (in the ⋯ menu) posts what you type (Discord markdown works), an optional contact, and which view you were in to a Discord forum through `functions/api/feedback.js`, a Cloudflare Pages Function. Screenshots or recordings (up to 4, 10 MB total), device and browser info, recent console messages and the files open in the editor are each sent only if you tick them, and each can be previewed first. To enable it on your own deployment, set the Pages secret `DISCORD_WEBHOOK_URL` to a webhook for a Discord forum channel; each message becomes its own post. Bind a KV namespace as `FEEDBACK_KV` to number them #1, #2, ...; without it they get a short time-based id.

**Share** is put together in the browser too. The link carries the content itself, after the `#`, which browsers never send to a server, so anyone with the link can read it. Before you copy it, Share leaves out files the playbook doesn't use, lists anything that looks like a password, token or private key and swaps the ticked ones for a placeholder, and can open the link on the same view, task and host. Add a passphrase and the content is encrypted in the browser (AES-GCM, key from PBKDF2-SHA256), so the link alone shows nothing. Projects too big for a link go into a small `.ansible101` share file instead, which opens the same way when dropped on the site.

It can be installed as an app (the install button in the address bar on Chrome and Edge). A service worker keeps the files the app has already loaded so it opens offline; it never fetches anything itself. Installed, it shows up in "Open with" for `.yml`, `.yaml` and `.ini` files.

## Reference pages

Alongside the guides, [ansible101.com/filters](https://ansible101.com/filters) has a page per Jinja2 filter and test, and [ansible101.com/errors](https://ansible101.com/errors) a page per common error. Their examples are checked against real Ansible rather than written by hand:

```bash
bash scripts/ansible-versions.sh   # once: one ansible-core per version, in ~/.ansible101-versions
npm run verify:filters   # runs every filter example in each version, records the output
npm run verify:errors    # reproduces every error in each version, records the exact output
npm run verify:modules   # runs every module example twice in each version
npm run verify:all       # all three; add -- --core 2.22 to any of them for one version
```

The versions are listed in `seo/versions.js` (currently ansible-core 2.17 to 2.22). Each page has a switch for the version whose results it shows; where every version agrees, it says so instead. On Windows the scripts run in WSL. `verify:filters` also runs each example through Ansible101's own engine and lists any differences. The build fails if a page has no recorded result for a version. After deploying, `npm run indexnow` tells Bing and other IndexNow search engines about every URL in the sitemap.

## What it understands

- `block` / `rescue` / `always`, `include_tasks`, `import_tasks`, `include_role` and `import_role` (with `tasks_from`), `import_playbook`, role `meta/main.yml` dependencies, roles with only defaults or vars
- Roles from `roles/` next to the playbook or at the root, and from vendored collections (`collections/ansible_collections/ns/coll/roles/...`)
- `loop` and `with_*`, `notify` and `listen`, role handlers (also notified as `role : handler`)
- Role `defaults/` and `vars/` as `main.yml` or a `main/` directory; `!vault` and `!unsafe` values (a vault-encrypted value counts as set; a fully encrypted file is noted, and checks it could explain are paused)
- `group_vars/` and `host_vars/` next to the inventory or the playbook, `vars_files` (including first-found lists), `vars_prompt`, magic variables (`inventory_hostname`, `groups`, `group_names`)
- Ansible's Jinja2 filters and tests: `map`, `selectattr`, `combine`, `default`, `regex_replace`, `dict2items`, `version`, `match` and many more

It reads your YAML; it doesn't run it. Facts, registered results and dynamic inventories are whatever you mock them as, and a few filters behave slightly differently from Ansible's. If the answer matters, check with `ansible-playbook --check`.

## Running it locally

Needs Node 18 or newer.

```bash
git clone https://github.com/aogunwoolu/ansible101.git
cd ansible101
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in dist/
```

## Code layout

```
src/
  App.jsx                 shell, modes, file handling, shared state
  components/
    RunList.jsx           virtualised run order with the overview strip
    FlowCanvas.jsx        graph (React Flow) and FlowNodes.jsx for its nodes
    TaskPanel.jsx         the selected task: explanation, variables with file:line
    ResolveView.jsx       variables for a host
    ChecksView.jsx        warnings and the 2.19 upgrade help
    RunLogPanel.jsx       paste a run log
    Landing.jsx, ui.jsx   landing page and shared parts
  lib/
    runModel.js           walks plays in run order into a tree with file:line
    flowLayout.js         run model → graph nodes and edges
    runLog.js             parses ansible-playbook / AWX output and matches it to tasks
    precedence.js         the 22-level variable precedence engine
    warnings.js           what will fail and likely mistakes (cases in warningCases.js)
    upgradeCheck.js       what changes in ansible-core 2.19
    projectModel.js       finds inventories, playbooks, roles and vars dirs in a project
    jinja2Engine.js       Nunjucks with Ansible's filters and tests
    parseInventory.js     INI / YAML / JSON inventories
    ansibleLimit.js       host pattern matching
    humanSpeak.js         task → plain-English sentence
```

The visual system (colours, type, components) is documented in [DESIGN.md](DESIGN.md).

Built with React, Vite, Tailwind, React Flow, Monaco, js-yaml, Nunjucks and zip.js. Type is Atkinson Hyperlegible and JetBrains Mono.

## License

[MIT](LICENSE)

Ansible® is a trademark of Red Hat, LLC. This project is not affiliated with, endorsed by or sponsored by Red Hat, Inc.
