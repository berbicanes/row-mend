import { onScopeDispose, shallowRef } from 'vue'
import { createImporter } from './importer.js'
import type { Fields, ImporterConfig } from './types.js'

/** Creates an importer whose `state` is a shallow ref. Call it inside setup(). */
export function useImporter<const F extends Fields>(config: ImporterConfig<F>) {
  const importer = createImporter<F>(config)
  const state = shallowRef(importer.getState())
  onScopeDispose(importer.subscribe(() => (state.value = importer.getState())))
  return { ...importer, state }
}
