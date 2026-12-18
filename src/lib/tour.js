/**
 * Short guided tours, one per mode. driver.js is only loaded when a tour
 * starts. A step's `hookKey` names a function in `hooks` to run when the
 * step opens (for example, switching tabs).
 */
export async function startTour(mode, hooks = {}) {
  // Skip steps whose element isn't on screen, unless an earlier hook will show it.
  const steps = (STEPS[mode] ?? []).filter((s) => s.appearsLater || document.querySelector(s.selector))
  if (steps.length === 0) return
  const [{ driver }] = await Promise.all([import('driver.js'), import('driver.js/dist/driver.css')])
  driver({
    showProgress: true,
    // A stray click outside the popover shouldn't throw away the tour.
    // Escape and the close button still end it.
    overlayClickBehavior: () => {},
    nextBtnText: 'Next',
    prevBtnText: 'Back',
    doneBtnText: 'Done',
    steps: steps.map(({ selector, title, description, side, hookKey }) => ({
      element: selector,
      onHighlightStarted: hookKey && hooks[hookKey] ? () => hooks[hookKey]() : undefined,
      popover: { title, description, side: side ?? 'bottom', align: 'start' },
    })),
  }).drive()
}

const STEPS = {
  playbook: [
    {
      selector: '[data-tour="flow-pane"]',
      title: 'What runs, in order',
      description: 'Every task in the order Ansible runs it, with the file and line it lives in. Tasks a <code>when:</code> would skip are struck through. Use the arrow keys to walk through the run.',
      side: 'right',
      hookKey: 'switchToRun',
    },
    {
      selector: '[data-tour="human-sidebar"]',
      appearsLater: true,
      hookKey: 'selectFirstTask',
      title: 'The selected task',
      description: 'What it does, with <code>{{ variables }}</code> filled in for the selected host, and where each value comes from, down to the line. Esc closes it.',
      side: 'left',
    },
    {
      selector: '[data-tour="btn-source"]',
      title: 'Your files',
      description: 'The playbook, its roles and every file in the project, with an editor. Any file:line link opens it there. Ctrl+B shows or hides it.',
    },
    {
      selector: '[data-tour="editor-pane"]',
      title: 'Your files',
      description: 'Edit here, or drop a file, a project folder or a .zip anywhere. Ctrl+B hides this, and any file:line link brings it back.',
      side: 'right',
    },
    {
      selector: '[data-tour="btn-inputs"]',
      title: 'Inputs',
      description: 'Values Ansible would only know when it runs: <code>-e</code> extra vars, what tasks register, and the facts a host would gather. Switch <code>ansible_os_family</code> to RedHat and the Debian-only tasks get skipped.',
      side: 'bottom',
    },
    {
      selector: '[data-tour="view-tabs"]',
      title: 'Run order, graph, variables, checks',
      description: 'The graph draws the same run as boxes. Variables answers "I set this in three places, which one wins?" for every host. Checks lists what Ansible will stop on.',
      hookKey: 'switchToResolve',
    },
    {
      selector: '[data-tour="resolver-table"]',
      appearsLater: true,
      title: 'Final values',
      description: 'Each row is a variable, the value it ends up with, and the file and line that set it. The number is its precedence level: 1 is weakest, 22 (-e) always wins. Click a row to see everything it beat.',
      side: 'top',
    },
  ],
  snippet: [
    {
      selector: '[data-tour="editor-pane"]',
      title: 'One task',
      description: 'Paste a single task. The card on the right explains it and renders any <code>{{ }}</code> values with the facts below the editor.',
      side: 'right',
    },
  ],
  jinja2: [
    {
      selector: '[data-tour="editor-pane"]',
      title: 'Expression',
      description: 'Type a Jinja2 expression, for example <code>{{ inventory_hostname | upper }}</code>.',
      side: 'right',
    },
    {
      selector: '[data-tour="jinja2-pane"]',
      title: 'Each filter, one at a time',
      description: 'The value after every filter in the chain, so you can see where it goes wrong.',
      side: 'left',
    },
    {
      selector: '[data-tour="btn-facts"]',
      title: 'Facts',
      description: 'The expression can use anything defined in Facts.',
    },
  ],
  limits: [
    {
      selector: '[data-tour="inventory-editor"]',
      title: 'Inventory',
      description: 'Add groups and hosts, or import a real inventory (INI, YAML or the JSON from <code>ansible-inventory --list</code>).',
      side: 'right',
    },
    {
      selector: '[data-tour="limit-input"]',
      title: 'Pattern',
      description: 'Type what you would pass to <code>--limit</code>, such as <code>web:&amp;production</code> or <code>all:!staging</code>. Groups and hosts autocomplete.',
    },
    {
      selector: '[data-tour="limit-results"]',
      title: 'Result',
      description: 'Matching hosts are green, the rest are struck through. Click a host to see its variables.',
      side: 'top',
    },
  ],
}
