import { DestroyRef, inject, signal } from '@angular/core'
import { createImporter } from './importer.js'
import type { Fields, ImporterConfig } from './types.js'

/** Creates an importer whose `state` is a signal. Call it in an injection context, such as a field initializer. */
export function injectImporter<const F extends Fields>(config: ImporterConfig<F>) {
  const importer = createImporter<F>(config)
  const state = signal(importer.getState())
  inject(DestroyRef).onDestroy(importer.subscribe(() => state.set(importer.getState())))
  return { ...importer, state: state.asReadonly() }
}
