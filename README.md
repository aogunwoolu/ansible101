# Ansible101

See what an Ansible playbook will do before you run it.

Paste a playbook (or drop a project folder or .zip) at [ansible101.com](https://ansible101.com) and you get:

- **Flow**: every play, task, condition, loop and handler in the order Ansible runs them. Tasks whose `when:` is false for your mock facts are faded out. Click a task to jump to its line, even when it lives in an included file or role.
- **An explanation of each task** in plain English, with `{{ variables }}` filled in for the selected host.
- **Variables**: for each host in your inventory, the value every variable ends up with and every place it was set, ranked by Ansible's precedence rules. Add `-e` extra vars or stand-in values for `set_fact` / `register` results and see what changes.

There are three smaller tools alongside it:

- **One task**: paste a single task and get its arguments explained and its templates rendered.
- **Jinja2**: type an expression and see the value after each filter in the chain.
- **--limit**: build or import an inventory (INI, YAML, or the JSON from `ansible-inventory --list`) and test host patterns against it.

Everything runs in the browser. Files aren't uploaded anywhere. Work is saved in local storage, and the Share button puts the content in the link itself, so don't share links to anything with secrets in it.

## What it understands

- `pre_tasks`, `roles`, `tasks`, `post_tasks` and `handlers`, in Ansible's order
- `block` / `rescue` / `always`
- `include_tasks`, `import_tasks`, `include_role`, `import_role` (with `tasks_from`), `import_playbook`, and roles from `meta/main.yml` dependencies
- `loop` and `with_*` loops, `notify` and `listen`
- Inventories in INI, YAML or JSON, including host ranges like `web[01:03]`, `group_vars/` and `host_vars/` next to the inventory or the playbook, `vars_files`, and roles from vendored collections
- Most common Jinja2 filters and tests (`map`, `selectattr`, `combine`, `default`, `regex_replace`, `version`, …)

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
  App.jsx                 modes, layout, file handling
  components/             the views (flow, sidebar, resolver, inventory lab, …)
  lib/
    parseYamlToFlow.js    playbook → flow nodes and edges
    precedence.js         the variable precedence engine
    projectModel.js       finds inventories, playbooks, roles and vars dirs in a project
    jinja2Engine.js       Nunjucks with Ansible's filters and tests added
    parseInventory.js     INI / YAML / JSON inventories
    ansibleLimit.js       host pattern matching
    humanSpeak.js         task → English sentence
```

Built with React, Vite, Tailwind, React Flow, Monaco, js-yaml, Nunjucks and zip.js.

## License

MIT

Ansible® is a trademark of Red Hat, LLC. This project is not affiliated with, endorsed by or sponsored by Red Hat, Inc.
