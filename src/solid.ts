import { createSignal, onCleanup } from 'solid-js'
import { createImporter } from './importer.js'
import type { Fields, ImporterConfig } from './types.js'

/** Creates an importer whose `state` is a signal: read it with `state()`. */
export function useImporter<const F extends Fields>(config: ImporterConfig<F>) {
  const importer = createImporter<F>(config)
  const [state, setState] = createSignal(importer.getState())
  onCleanup(importer.subscribe(() => setState(() => importer.getState())))
  return { ...importer, state }
}
