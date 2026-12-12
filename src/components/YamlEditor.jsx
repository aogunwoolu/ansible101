/* eslint-disable react/prop-types */
import React, { useRef, useEffect, useCallback } from 'react'
import MonacoEditor from '@monaco-editor/react'

const THEME = 'ansible101-dark'

function defineTheme(monaco) {
  monaco.editor.defineTheme(THEME, {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'type', foreground: '67e8f9' },
      { token: 'string', foreground: 'bef264' },
      { token: 'number', foreground: 'fbbf24' },
      { token: 'comment', foreground: '64748b', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'f9a8d4' },
    ],
    colors: {
      'editor.background': '#020617',
      'editor.foreground': '#e2e8f0',
      'editorLineNumber.foreground': '#475569',
      'editorLineNumber.activeForeground': '#cbd5e1',
      'editor.lineHighlightBackground': '#0f172a',
      'editor.selectionBackground': '#1e3a5f',
      'editorCursor.foreground': '#22d3ee',
      'editorWidget.background': '#0f172a',
      'editorSuggestWidget.background': '#0f172a',
      'editorSuggestWidget.border': '#334155',
      'scrollbarSlider.background': '#33415580',
      'scrollbarSlider.hoverBackground': '#475569',
    },
  })
}

/**
 * Monaco editor. `path` gives each file its own model, so undo history and
 * scroll position survive switching files. `highlightLine` flashes a line
 * and scrolls to it.
 */
export default function YamlEditor({ value, onChange, highlightLine, language = 'yaml', parseError = null, path }) {
  const editorRef = useRef(null)
  const monacoRef = useRef(null)
  const decorations = useRef(null)

  useEffect(() => {
    const editor = editorRef.current
    const monaco = monacoRef.current
    if (!editor || !monaco) return
    decorations.current?.clear()
    if (!highlightLine) return
    decorations.current = editor.createDecorationsCollection([{
      range: new monaco.Range(highlightLine, 1, highlightLine, 1),
      options: { isWholeLine: true, className: 'a101-line-highlight', linesDecorationsClassName: 'a101-line-marker' },
    }])
    editor.revealLineInCenter(highlightLine)
  }, [highlightLine, path])

  useEffect(() => {
    const editor = editorRef.current
    const monaco = monacoRef.current
    const model = editor?.getModel()
    if (!model || !monaco) return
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

  const onMount = useCallback((editor, monaco) => {
    editorRef.current = editor
    monacoRef.current = monaco
  }, [])

  return (
    <div className="h-full w-full overflow-hidden">
      <MonacoEditor
        height="100%"
        path={path}
        language={language}
        value={value}
        onChange={onChange}
        beforeMount={defineTheme}
        onMount={onMount}
        theme={THEME}
        loading={<div className="p-4 text-xs text-slate-500">Loading editor…</div>}
        options={{
          fontSize: 13,
          fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, monospace",
          minimap: { enabled: false },
          scrollBeyondLastLine: false,
          wordWrap: 'on',
          tabSize: 2,
          insertSpaces: true,
          automaticLayout: true,
          padding: { top: 10, bottom: 10 },
          renderLineHighlight: 'line',
          scrollbar: { verticalScrollbarSize: 8, horizontalScrollbarSize: 8 },
        }}
      />
    </div>
  )
}
