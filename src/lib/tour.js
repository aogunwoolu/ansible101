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
      description: 'Edit here or drop files on it. Other files in the project (roles, included task files) are listed on the left. Click one to edit it.',
      side: 'right',
    },
    {
      selector: '[data-tour="flow-pane"]',
      title: 'What runs, in order',
      description: 'Every play, task, condition and handler. Tasks whose <code>when:</code> is false for your mock facts are faded. Click a node to jump to its line.',
      side: 'left',
    },
    {
      selector: '[data-tour="human-sidebar"]',
      title: 'Plain-English explanation',
      description: 'What each task does, with <code>{{ variables }}</code> filled in for the selected host.',
      side: 'left',
    },
    {
      selector: '[data-tour="btn-facts"]',
      title: 'Mock facts',
      description: 'Pretend to be a different host. Change <code>ansible_os_family</code> to RedHat and watch the Debian-only tasks fade.',
    },
    {
      selector: '[data-tour="view-tabs"]',
      title: 'Variables tab',
      description: 'Answers "I set this variable in three places, which one wins?" for each host in your inventory.',
      hookKey: 'switchToResolve',
    },
    {
      selector: '[data-tour="resolver-table"]',
      appearsLater: true,
      title: 'Final values',
      description: 'Each row is a variable and the value it ends up with. The number badge is its precedence level, from 1 (weakest) to 22 (extra vars, always win). Click a row to see every place it was set.',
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
