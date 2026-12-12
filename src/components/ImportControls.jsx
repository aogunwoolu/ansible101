/* eslint-disable react/prop-types */
import { FolderInput, FileArchive, FileText } from 'lucide-react'
import { readFolderInput, readZip, readFileList, stripCommonRoot } from '../lib/useFileDrop'

/** Click-to-import buttons for files, a folder or a .zip. Drag and drop works alongside them. */
export default function ImportControls({ onFiles, onError, onBusyChange, className = '', variant = 'default' }) {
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

  const tone = variant === 'onsignal'
    ? 'h-12 border-white/80 text-onsignal hover:bg-white/10'
    : 'h-9 border-ink text-ink hover:bg-panel2'
  const btn = `cursor-pointer inline-flex items-center gap-2 rounded-sm border-2 px-3 text-sm font-bold focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 ${tone}`
  return (
    <div className={`flex flex-wrap items-center justify-center gap-2 ${className}`}>
      <label className={btn}>
        <FileText size={16} />
        Open files
        <input type="file" multiple className="sr-only" onChange={(e) => run(e, readFileList, 'Those files look empty or binary.')} />
      </label>
      <label className={btn}>
        <FolderInput size={16} />
        Open folder
        <input type="file" webkitdirectory="" directory="" multiple className="sr-only" onChange={(e) => run(e, readFolderInput, 'No text files found in that folder.')} />
      </label>
      <label className={btn}>
        <FileArchive size={16} />
        Open .zip
        <input type="file" accept=".zip" className="sr-only" onChange={(e) => run(e, async (l) => stripCommonRoot(await readZip(l[0])), 'No text files found in that zip.')} />
      </label>
    </div>
  )
}
