/**
 * useFileDrop returns { isDragging, isProcessing, error, dropProps }.
 * Spread dropProps onto any element to make it a drop target.
 *
 * Preserves full relative paths so an entire Ansible project (group_vars/,
 * host_vars/, roles/<r>/defaults/main.yml, collections/…) can be dropped and
 * resolved. Handles:
 *  - a dragged folder        → recursive webkitGetAsEntry() traversal
 *  - a dragged file          → added with its name
 *  - a .zip                  → extracted; entry paths kept intact
 *  - <input webkitdirectory> → see readFolderInput()
 *
 * After collection, a single shared leading directory is stripped so
 * "myproject/group_vars/all.yml" becomes "group_vars/all.yml".
 */
import { useState, useCallback } from 'react'

// Skipped as binary. Includes the install media (rpm, deb, iso…) that
// repos often keep under roles/*/files/.
const BINARY_EXT = /\.(png|jpe?g|gif|bmp|ico|webp|svg|pdf|exe|bin|zip|tar|gz|tgz|bz2|xz|zst|lz4|rar|7z|mp[34]|wav|avi|mov|mkv|ttf|woff2?|eot|otf|so|dylib|dll|class|pyc|rpm|deb|jar|war|ear|whl|iso|img|vmdk|vdi|qcow2?|ova|sqlite3?|db|msi|pkg|dmg|appimage|snap)$/i

// Bigger than any real YAML/INI/template; decoding these as text hangs the tab.
const MAX_TEXT_FILE_BYTES = 5 * 1024 * 1024

function isBinary(name) { return BINARY_EXT.test(name) }
function isTooLarge(size) { return typeof size === 'number' && size > MAX_TEXT_FILE_BYTES }

// OS/archive cruft we never want in the virtual file tree
function isJunk(path) {
  if (path.includes('__MACOSX')) return true
  return path.split('/').some((seg) => seg === '.DS_Store' || seg === 'Thumbs.db')
}

/**
 * Recursively read a webkit FileSystemEntry into {name, content}[] with full
 * relative paths. Resolves to [] for binary/junk/unreadable entries.
 */
function readEntry(entry, prefix = '') {
  return new Promise((resolve) => {
    if (!entry) { resolve([]); return }

    if (entry.isFile) {
      const fullPath = prefix + entry.name
      if (isBinary(fullPath) || isJunk(fullPath)) { resolve([]); return }
      entry.file(
        (file) => {
          if (isTooLarge(file.size)) { resolve([]); return }
          file.text()
            .then((content) => resolve([{ name: fullPath, content }]))
            .catch(() => resolve([]))
        },
        () => resolve([]),
      )
      return
    }

    if (entry.isDirectory) {
      const reader = entry.createReader()
      const collected = []
      // readEntries returns at most ~100 entries per call, so loop until empty.
      const readBatch = () => {
        reader.readEntries(
          (entries) => {
            if (entries.length === 0) {
              Promise.all(collected.map((e) => readEntry(e, `${prefix}${entry.name}/`)))
                .then((arrs) => resolve(arrs.flat()))
              return
            }
            collected.push(...entries)
            readBatch()
          },
          () => resolve([]),
        )
      }
      readBatch()
      return
    }

    resolve([])
  })
}

// zip.js rather than JSZip: JSZip misreads zip64 archives over 4GB, which
// repos that vendor install media can reach. Loaded only when a zip is opened.
export async function readZip(file) {
  const { ZipReader, BlobReader, TextWriter } = await import('@zip.js/zip.js')
  const out = []
  const reader = new ZipReader(new BlobReader(file))
  try {
    for (const entry of await reader.getEntries()) {
      if (entry.directory || !entry.filename || isBinary(entry.filename) || isJunk(entry.filename)) continue
      if (isTooLarge(entry.uncompressedSize)) continue
      out.push({ name: entry.filename, content: await entry.getData(new TextWriter()) })
    }
  } finally {
    await reader.close()
  }
  return out
}

/**
 * Strip a single shared leading directory when EVERY file shares it.
 * Leaves multi-root drops (group_vars/ + roles/ side by side) untouched.
 */
export function stripCommonRoot(files) {
  if (files.length < 2) return files
  const firstSeg = files[0].name.split('/')[0]
  if (!firstSeg || firstSeg === files[0].name) return files // no dir component
  const allShare = files.every((f) => f.name.startsWith(`${firstSeg}/`))
  if (!allShare) return files
  const inner = files.map((f) => f.name.slice(firstSeg.length + 1))
  // A role opened on its own: the folder name is the role's name, so keep it.
  const isRole = inner.some((p) => /^tasks\/main\.ya?ml$/.test(p))
    && inner.some((p) => /^(defaults|vars|meta|handlers)\/main\.ya?ml$/.test(p))
  if (isRole) return files
  return files.map((f, i) => ({ ...f, name: inner[i] }))
}

/**
 * Extract {name, content}[] from a DataTransfer (folder entries, files, or zips),
 * preserving full relative paths with the shared root stripped.
 *
 * IMPORTANT: reads dataTransfer.items / webkitGetAsEntry SYNCHRONOUSLY (before the
 * first await). The DataTransfer is emptied once the drop handler returns.
 */
export async function readDataTransferFiles(dataTransfer) {
  const items = dataTransfer.items ? Array.from(dataTransfer.items) : []
  const entries = items
    .filter((it) => it.kind === 'file' && typeof it.webkitGetAsEntry === 'function')
    .map((it) => it.webkitGetAsEntry())
    .filter(Boolean)
  const plainFiles = Array.from(dataTransfer.files || [])

  let results = []
  if (entries.length > 0) {
    // Entry traversal preserves folder structure. Zips read as binary here
    // (skipped), so handle them separately from the plain file list below.
    const arrs = await Promise.all(entries.map((en) => readEntry(en)))
    results = arrs.flat()
    for (const f of plainFiles) {
      if (f.name.toLowerCase().endsWith('.zip')) results.push(...await readZip(f))
    }
  } else {
    for (const f of plainFiles) {
      if (f.name.toLowerCase().endsWith('.zip')) results.push(...await readZip(f))
      else if (!isBinary(f.name) && !isJunk(f.name) && !isTooLarge(f.size)) {
        results.push({ name: f.name, content: await f.text() })
      }
    }
  }
  return stripCommonRoot(results.filter((r) => r.name))
}

/**
 * @param {(files: Array<{name:string, content:string}>) => void} onFiles
 */
export function useFileDrop(onFiles) {
  const [isDragging, setIsDragging] = useState(false)
  const [isProcessing, setIsProcessing] = useState(false)
  const [error, setError] = useState(null)

  const onDragOver = useCallback((e) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(true)
  }, [])

  const onDragLeave = useCallback((e) => {
    // only clear when actually leaving the drop target (not a child)
    if (!e.currentTarget.contains(e.relatedTarget)) setIsDragging(false)
  }, [])

  const onDrop = useCallback(async (e) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)
    setError(null)
    setIsProcessing(true)
    try {
      const results = await readDataTransferFiles(e.dataTransfer)
      if (results.length > 0) onFiles(results)
      else setError('No text files found in that drop.')
    } catch (err) {
      setError(`Couldn't read that drop: ${err.message || err}`)
    } finally {
      setIsProcessing(false)
    }
  }, [onFiles])

  return {
    isDragging,
    isProcessing,
    error,
    dropProps: { onDragOver, onDragLeave, onDrop },
  }
}

/** Read plain picked files (zips are unpacked). */
export async function readFileList(fileList) {
  const out = []
  for (const f of Array.from(fileList || [])) {
    if (f.name.toLowerCase().endsWith('.zip')) out.push(...await readZip(f))
    else if (!isBinary(f.name) && !isJunk(f.name) && !isTooLarge(f.size)) out.push({ name: f.name, content: await f.text() })
  }
  return stripCommonRoot(out)
}

/**
 * Read a FileList from <input type="file" webkitdirectory> into
 * {name, content}[] using webkitRelativePath, with the shared root stripped.
 */
export async function readFolderInput(fileList) {
  const files = Array.from(fileList || [])
  const out = []
  for (const f of files) {
    const path = f.webkitRelativePath || f.name
    if (isBinary(path) || isJunk(path) || isTooLarge(f.size)) continue
    out.push({ name: path, content: await f.text() })
  }
  return stripCommonRoot(out)
}
