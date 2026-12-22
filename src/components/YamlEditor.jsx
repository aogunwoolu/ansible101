/* eslint-disable react/prop-types */
import React, { useRef, useEffect, useCallback, useState } from 'react'
import MonacoEditor, { loader } from '@monaco-editor/react'
import * as monaco from 'monaco-editor/editor/editor.api'
// The bare API leaves out hovers and problem navigation: add them so the
// checks' squiggles explain themselves on hover, and F8 steps through them.
import 'monaco-editor/editor/contrib/hover/browser/hoverContribution'
import 'monaco-editor/editor/contrib/gotoError/browser/gotoError'
import 'monaco-editor/languages/definitions/yaml/register'
import 'monaco-editor/languages/definitions/shell/register'
import 'monaco-editor/languages/definitions/python/register'
import 'monaco-editor/languages/definitions/ini/register'
import 'monaco-editor/languages/definitions/markdown/register'
import 'monaco-editor/languages/definitions/javascript/register'
import 'monaco-editor/languages/definitions/handlebars/register'
import 'monaco-editor/languages/definitions/ruby/register'
import EditorWorker from 'monaco-editor/editor/editor.worker?worker'

// Bundle Monaco instead of fetching it from a CDN: nothing leaves the browser.
globalThis.MonacoEnvironment = { getWorker: () => new EditorWorker() }
loader.config({ monaco })

const LIGHT = 'a101-light'
const DARK = 'a101-dark'

// Tokens the base themes colour (Jinja2, scripts and templates use them): all ink here, strings a step quieter.
const INK_TOKENS = ['variable', 'variable.predefined', 'variable.parameter', 'constant', 'regexp', 'annotation', 'delimiter', 'delimiter.html', 'delimiter.xml', 'tag', 'metatag', 'metatag.html', 'metatag.content.html', 'key', 'attribute.name', 'keyword.flow', 'keyword.json', 'number.hex']
const STRING_TOKENS = ['string.html', 'string.sql', 'string.key.json', 'string.value.json', 'attribute.value', 'attribute.value.html', 'attribute.value.number', 'attribute.value.unit']
const monochrome = (ink, quiet) => [...INK_TOKENS.map((token) => ({ token, foreground: ink })), ...STRING_TOKENS.map((token) => ({ token, foreground: quiet }))]

function defineThemes(m) {
  m.editor.defineTheme(LIGHT, {
    base: 'vs',
    inherit: true,
    rules: [
      // Monochrome: green, orange and red mean state everywhere else, so code doesn't use them.
      ...monochrome('121212', '42423E'),
      { token: 'type', foreground: '121212', fontStyle: 'bold' },
      { token: 'string', foreground: '42423E' },
      { token: 'string.yaml', foreground: '42423E' },
      { token: 'type.yaml', foreground: '121212', fontStyle: 'bold' },
      { token: 'number.yaml', foreground: '121212' },
      { token: 'keyword.yaml', foreground: '121212', fontStyle: 'bold' },
      { token: 'number', foreground: '121212' },
      { token: 'keyword', foreground: '121212', fontStyle: 'bold' },
      { token: 'comment', foreground: '686862', fontStyle: 'italic' },
    ],
    colors: {
      'editor.background': '#FFFFFF',
      'editor.foreground': '#121212',
      'editorLineNumber.foreground': '#73736C',
      'editorLineNumber.activeForeground': '#121212',
      'editor.lineHighlightBackground': '#F4F4F0',
      'editor.selectionBackground': '#BFD5F2',
      'editorCursor.foreground': '#0057B8',
      'editorIndentGuide.background1': '#E6E6E0',
      'editorWidget.background': '#FFFFFF',
      'editorWidget.border': '#B2B2AB',
      'editorError.foreground': '#BE1E1E',
      'editorWarning.foreground': '#C44200',
      'editorInfo.foreground': '#73736C',
      // Bracket pairs stay ink too (Monaco colours them by depth: {{ }} came out blue).
      'editorBracketHighlight.foreground1': '#121212',
      'editorBracketHighlight.foreground2': '#121212',
      'editorBracketHighlight.foreground3': '#121212',
      'editorBracketHighlight.foreground4': '#121212',
      'editorBracketHighlight.foreground5': '#121212',
      'editorBracketHighlight.foreground6': '#121212',
    },
  })
  m.editor.defineTheme(DARK, {
    base: 'vs-dark',
    inherit: true,
    rules: [
      ...monochrome('ECECE7', 'C4C4BE'),
      { token: 'type', foreground: 'ECECE7', fontStyle: 'bold' },
      { token: 'string', foreground: 'C4C4BE' },
      { token: 'string.yaml', foreground: 'C4C4BE' },
      { token: 'type.yaml', foreground: 'ECECE7', fontStyle: 'bold' },
      { token: 'number.yaml', foreground: 'ECECE7' },
      { token: 'keyword.yaml', foreground: 'ECECE7', fontStyle: 'bold' },
      { token: 'number', foreground: 'ECECE7' },
      { token: 'keyword', foreground: 'ECECE7', fontStyle: 'bold' },
      { token: 'comment', foreground: '96968F', fontStyle: 'italic' },
    ],
    colors: {
      'editor.background': '#1E1E1D',
      'editor.foreground': '#ECECE7',
      'editorLineNumber.foreground': '#8E8E88',
      'editorLineNumber.activeForeground': '#ECECE7',
      'editor.lineHighlightBackground': '#262624',
      'editor.selectionBackground': '#24467A',
      'editorCursor.foreground': '#84B4F6',
      'editorIndentGuide.background1': '#30302E',
      'editorWidget.background': '#252524',
      'editorWidget.border': '#56564F',
      'editorError.foreground': '#F86460',
      'editorWarning.foreground': '#FF8C46',
      'editorInfo.foreground': '#8E8E88',
      'editorBracketHighlight.foreground1': '#ECECE7',
      'editorBracketHighlight.foreground2': '#ECECE7',
      'editorBracketHighlight.foreground3': '#ECECE7',
      'editorBracketHighlight.foreground4': '#ECECE7',
      'editorBracketHighlight.foreground5': '#ECECE7',
      'editorBracketHighlight.foreground6': '#ECECE7',
    },
  })
}

/**
 * Monaco editor. `path` gives each file its own model, so undo history and
 * scroll position survive switching files. `highlightLine` marks a line and
 * scrolls to it. `markers` underlines findings from the checks:
 * [{ line, needle, severity: 'error' | 'warning' | 'info', message }].
 */
export default function YamlEditor({ value, onChange, highlightLine, language = 'yaml', parseError = null, path, theme = 'light', markers = null }) {
  const editorRef = useRef(null)
  const decorations = useRef(null)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    const editor = editorRef.current
    if (!editor) return
    decorations.current?.clear()
    if (!highlightLine) return
    decorations.current = editor.createDecorationsCollection([{
      range: new monaco.Range(highlightLine, 1, highlightLine, 1),
      options: { isWholeLine: true, className: 'a101-line', linesDecorationsClassName: 'a101-line-marker' },
    }])
    editor.revealLineInCenterIfOutsideViewport(highlightLine)
  }, [highlightLine, path, mounted])

  useEffect(() => {
    const model = editorRef.current?.getModel()
    if (!model) return
    if (!parseError) { monaco.editor.setModelMarkers(model, 'yaml', []); return }
    const line = Math.min((parseError.line ?? 0) + 1, model.getLineCount())
    monaco.editor.setModelMarkers(model, 'yaml', [{
      severity: monaco.MarkerSeverity.Error,
      startLineNumber: line,
      startColumn: (parseError.column ?? 0) + 1,
      endLineNumber: line,
      endColumn: model.getLineMaxColumn(line),
      message: parseError.message,
    }])
  }, [parseError, value, path, mounted])

  // Squiggles for the checks, under the word each finding is about (or the
  // line's text when the word isn't on it).
  useEffect(() => {
    const model = editorRef.current?.getModel()
    if (!model) return
    const sev = { error: monaco.MarkerSeverity.Error, warning: monaco.MarkerSeverity.Warning, info: monaco.MarkerSeverity.Info }
    const count = model.getLineCount()
    monaco.editor.setModelMarkers(model, 'a101-checks', (markers ?? []).filter((m) => m.line >= 1 && m.line <= count).map((m) => {
      const text = model.getLineContent(m.line)
      const at = m.needle ? text.indexOf(m.needle) : -1
      const indent = text.length - text.trimStart().length
      return {
        severity: sev[m.severity] ?? monaco.MarkerSeverity.Warning,
        startLineNumber: m.line,
        endLineNumber: m.line,
        startColumn: (at >= 0 ? at : indent) + 1,
        endColumn: at >= 0 ? at + m.needle.length + 1 : model.getLineMaxColumn(m.line),
        message: m.message,
        source: m.source,
      }
    }))
  }, [markers, value, path, mounted])

  const onMount = useCallback((editor) => { editorRef.current = editor; setMounted(true) }, [])

  return (
    <div className="h-full w-full overflow-hidden bg-panel">
      <MonacoEditor
        height="100%"
        path={path}
        language={language}
        value={value}
        onChange={onChange}
        beforeMount={defineThemes}
        onMount={onMount}
        theme={theme === 'dark' ? DARK : LIGHT}
        loading={<div className="p-4 text-sm text-ink3">Loading editor…</div>}
        options={{
          fontSize: 13,
          lineHeight: 20,
          fontFamily: "'JetBrains Mono', Consolas, monospace",
          minimap: { enabled: false },
          scrollBeyondLastLine: false,
          // Like the engineer's own editor: long lines scroll rather than wrap mid-expression.
          wordWrap: language === 'handlebars' ? 'on' : 'off',
          tabSize: 2,
          insertSpaces: true,
          automaticLayout: true,
          padding: { top: 10, bottom: 10 },
          renderLineHighlight: 'line',
          stickyScroll: { enabled: true },
          scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
          fixedOverflowWidgets: true,
        }}
      />
    </div>
  )
}
