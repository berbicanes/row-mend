import { createImporter } from './importer.js'
import type { Fields, ImporterConfig, ImporterState } from './types.js'

/** Creates an importer that is also a Svelte store: read its state with `$importer`. */
export function importerStore<const F extends Fields>(config: ImporterConfig<F>) {
  const importer = createImporter<F>(config)
  return {
    ...importer,
    subscribe(run: (state: ImporterState<keyof F & string>) => void) {
      run(importer.getState())
      return importer.subscribe(() => run(importer.getState()))
    },
  }
}
