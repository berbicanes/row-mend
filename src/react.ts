'use client'
import { useEffect, useRef, useState, useSyncExternalStore, type ChangeEvent, type DragEvent } from 'react'
import { createImporter } from './importer.js'
import type { Fields, ImporterConfig } from './types.js'

/**
 * Creates one importer for the life of the component. `fields` are read once;
 * `onComplete` and `validateRow` always use the latest render.
 */
export function useImporter<const F extends Fields>(config: ImporterConfig<F>) {
  const latest = useRef(config)
  useEffect(() => {
    latest.current = config
  })
  const [importer] = useState(() =>
    createImporter<F>({
      ...config,
      onComplete: (rows, meta) => latest.current.onComplete?.(rows, meta),
      ...(config.validateRow && { validateRow: (row) => latest.current.validateRow?.(row) }),
    }),
  )
  const state = useSyncExternalStore(importer.subscribe, importer.getState, importer.getState)
  const [isDragging, setDragging] = useState(false)

  return {
    ...importer,
    state,
    isDragging,
    /** Spread on an <input>. */
    getInputProps: () => ({
      type: 'file' as const,
      accept: '.csv,.tsv,.txt,.xlsx',
      onChange: (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.currentTarget.files?.[0]
        // Lets the same file be picked again after a reset.
        event.currentTarget.value = ''
        if (file) void importer.loadFile(file)
      },
    }),
    /** Spread on the element that accepts dropped files. */
    getDropzoneProps: () => ({
      onDragOver: (event: DragEvent) => {
        event.preventDefault()
        setDragging(true)
      },
      onDragLeave: (event: DragEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
      },
      onDrop: (event: DragEvent) => {
        event.preventDefault()
        setDragging(false)
        const file = event.dataTransfer.files[0]
        if (file) void importer.loadFile(file)
      },
    }),
  }
}
