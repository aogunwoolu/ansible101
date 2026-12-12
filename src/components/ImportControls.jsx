/* eslint-disable react/prop-types */
import { FolderInput, FileArchive, FileText } from 'lucide-react'
import { readFolderInput, readZip, readFileList, stripCommonRoot } from '../lib/useFileDrop'

/** Click-to-import buttons for files, a folder or a .zip. Drag and drop works alongside them. */
export default function ImportControls({ onFiles, onError, onBusyChange, className = '' }) {
  const run = async (e, read, emptyMsg) => {
    const list = e.target.files
    if (!list?.length) return
    onBusyChange?.(true)
    onError?.(null)
    try {
      const results = await read(list)
      if (results.length) onFiles?.(results)
      else onError?.(emptyMsg)
    } catch (err) {
      onError?.(`Couldn't read that: ${err.message || err}`)
    } finally {
      e.target.value = ''
      onBusyChange?.(false)
    }
  }

  const btn = 'cursor-pointer flex items-center gap-2 px-3 py-2 rounded-md border text-sm focus-within:ring-2 focus-within:ring-cyan-500'
  return (
    <div className={`flex flex-wrap items-center justify-center gap-2 ${className}`}>
      <label className={`${btn} border-slate-600 text-slate-200 hover:border-slate-400`}>
        <FileText size={14} />
        Open files
        <input type="file" multiple className="sr-only" onChange={(e) => run(e, readFileList, 'Those files look empty or binary.')} />
      </label>
      <label className={`${btn} border-slate-600 text-slate-200 hover:border-slate-400`}>
        <FolderInput size={14} />
        Open folder
        <input type="file" webkitdirectory="" directory="" multiple className="sr-only" onChange={(e) => run(e, readFolderInput, 'No text files found in that folder.')} />
      </label>
      <label className={`${btn} border-slate-600 text-slate-200 hover:border-slate-400`}>
        <FileArchive size={14} />
        Open .zip
        <input type="file" accept=".zip" className="sr-only" onChange={(e) => run(e, async (l) => stripCommonRoot(await readZip(l[0])), 'No text files found in that zip.')} />
      </label>
    </div>
  )
}
