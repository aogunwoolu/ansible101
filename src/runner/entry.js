/**
 * In-place runner for the filter and test reference pages.
 *
 * Each example is a [data-run] block with static <pre>s for its variables,
 * expression and the result real Ansible returned. This file is tiny: it only
 * waits for "Edit and run". The engine (nunjucks, js-yaml) loads on that
 * first click, so reading a page costs nothing extra.
 */
// The buttons only work with this script, so they start hidden.
for (const b of document.querySelectorAll('[data-run-open]')) b.hidden = false

document.addEventListener('click', async (e) => {
  const btn = e.target.closest?.('[data-run-open]')
  if (!btn) return
  const block = btn.closest('[data-run]')
  if (!block || block.dataset.running) return
  block.dataset.running = '1'
  btn.disabled = true
  btn.textContent = 'Loading…'
  try {
    const { openRunner } = await import('./ui.js')
    openRunner(block, btn)
  } catch {
    btn.disabled = false
    btn.textContent = 'Edit and run'
    delete block.dataset.running
    const link = block.querySelector('[data-run-app]')
    if (link) window.location.href = link.href
  }
})
