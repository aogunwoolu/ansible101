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
      selector: '[data-tour="editor-pane"]',
      title: 'Your playbook',
      description: 'Edit here, or drop a file, a project folder or a .zip on it. Roles and included files show in the file list on the left.',
      side: 'right',
    },
    {
      selector: '[data-tour="flow-pane"]',
      title: 'What runs, in order',
      description: 'Every task in the order Ansible runs it, with the file and line it lives in. Tasks a <code>when:</code> would skip are struck through. Use the arrow keys to walk through the run.',
      side: 'left',
    },
    {
      selector: '[data-tour="human-sidebar"]',
      title: 'The selected task',
      description: 'What it does, with <code>{{ variables }}</code> filled in for the selected host, and where each value comes from, down to the line.',
      side: 'left',
    },
    {
      selector: '[data-tour="btn-facts"]',
      title: 'Mock facts',
      description: 'Pretend to be a different host. Switch <code>ansible_os_family</code> to RedHat and the Debian-only tasks get skipped.',
      side: 'top',
    },
    {
      selector: '[data-tour="view-tabs"]',
      title: 'Run order, graph, variables',
      description: 'The graph draws the same run as boxes. Variables answers "I set this in three places, which one wins?" for every host in your inventory.',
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
      description: 'Paste a single task. The card on the right explains it and renders any <code>{{ }}</code> values with your mock facts.',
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
      title: 'Variables',
      description: 'The expression can use anything defined in Mock facts.',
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
