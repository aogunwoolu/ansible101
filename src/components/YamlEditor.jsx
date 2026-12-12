/* eslint-disable react/prop-types */
import React, { useRef, useEffect, useCallback } from 'react'
import MonacoEditor, { loader } from '@monaco-editor/react'
import * as monaco from 'monaco-editor/editor/editor.api'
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

function defineThemes(m) {
  m.editor.defineTheme(LIGHT, {
    base: 'vs',
    inherit: true,
    rules: [
      { token: 'type', foreground: '00489C', fontStyle: 'bold' },
      { token: 'string', foreground: '1E6B34' },
      { token: 'number', foreground: 'A33A00' },
      { token: 'keyword', foreground: '7A1FA2' },
      { token: 'comment', foreground: '7A7A72', fontStyle: 'italic' },
    ],
    colors: {
      'editor.background': '#FFFFFF',
      'editor.foreground': '#121212',
      'editorLineNumber.foreground': '#A0A098',
      'editorLineNumber.activeForeground': '#121212',
      'editor.lineHighlightBackground': '#F4F4F0',
      'editor.selectionBackground': '#BFD5F2',
      'editorCursor.foreground': '#0057B8',
      'editorIndentGuide.background1': '#E6E6E0',
      'editorWidget.background': '#FFFFFF',
      'editorWidget.border': '#B2B2AB',
    },
  })
  m.editor.defineTheme(DARK, {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'type', foreground: '84B4F6', fontStyle: 'bold' },
      { token: 'string', foreground: '9BD6A0' },
      { token: 'number', foreground: 'FFB27A' },
      { token: 'keyword', foreground: 'D7A8F0' },
      { token: 'comment', foreground: '8A8A84', fontStyle: 'italic' },
    ],
    colors: {
      'editor.background': '#1E1E1D',
      'editor.foreground': '#ECECE7',
      'editorLineNumber.foreground': '#6A6A65',
      'editorLineNumber.activeForeground': '#ECECE7',
      'editor.lineHighlightBackground': '#262624',
      'editor.selectionBackground': '#24467A',
      'editorCursor.foreground': '#84B4F6',
      'editorIndentGuide.background1': '#30302E',
      'editorWidget.background': '#252524',
      'editorWidget.border': '#56564F',
    },
  })
}

/**
 * Monaco editor. `path` gives each file its own model, so undo history and
 * scroll position survive switching files. `highlightLine` marks a line and
 * scrolls to it.
 */
export default function YamlEditor({ value, onChange, highlightLine, language = 'yaml', parseError = null, path, theme = 'light' }) {
  const editorRef = useRef(null)
  const decorations = useRef(null)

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
  }, [highlightLine, path])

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
  }, [parseError, value, path])

  const onMount = useCallback((editor) => { editorRef.current = editor }, [])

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
          wordWrap: 'on',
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
