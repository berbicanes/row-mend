// @vitest-environment jsdom
import '@angular/compiler'
import { createEnvironmentInjector, runInInjectionContext, type EnvironmentInjector } from '@angular/core'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createRoot } from 'solid-js'
import { get } from 'svelte/store'
import { effectScope } from 'vue'
import { expect, test } from 'vitest'
import { injectImporter } from '../src/angular.js'
import { useImporter as useReact } from '../src/react.js'
import { useImporter as useSolid } from '../src/solid.js'
import { importerStore } from '../src/svelte.js'
import { useImporter as useVue } from '../src/vue.js'

const fields = { a: { required: true } } as const

test('react: picks a file, renders state and calls the latest onComplete', async () => {
  const seen: string[] = []
  function App({ tag }: { tag: string }) {
    const importer = useReact({ fields, onComplete: (rows) => void seen.push(tag + rows[0]!.a) })
    return (
      <div {...importer.getDropzoneProps()} data-testid="zone">
        <input {...importer.getInputProps()} aria-label="file" />
        <p>{importer.state.step}</p>
        <button onClick={() => importer.validate()}>validate</button>
        <button onClick={() => importer.submit()}>submit</button>
      </div>
    )
  }
  const view = render(<App tag="old" />)
  view.rerender(<App tag="new" />)
  fireEvent.change(screen.getByLabelText('file'), { target: { files: [new File(['a\n1'], 'a.csv')] } })
  await screen.findByText('mapping')
  await act(async () => screen.getByText('validate').click())
  await screen.findByText('review')
  await act(async () => screen.getByText('submit').click())
  await waitFor(() => expect(seen).toEqual(['new1']))
  fireEvent.drop(screen.getByTestId('zone'), { dataTransfer: { files: [new File(['a\n2'], 'b.csv')] } })
  await screen.findByText('mapping')
})

test('vue', async () => {
  const scope = effectScope()
  const importer = scope.run(() => useVue({ fields }))!
  await importer.loadText('a\n1')
  expect(importer.state.value.step).toBe('mapping')
  scope.stop()
  importer.reset()
  expect(importer.state.value.step).toBe('mapping')
})
test('svelte', async () => {
  const importer = importerStore({ fields })
  expect(get(importer).step).toBe('idle')
  await importer.loadText('a\n1')
  expect(get(importer).step).toBe('mapping')
})
test('solid', async () => {
  const { importer, dispose } = createRoot((dispose) => ({ importer: useSolid({ fields }), dispose }))
  await importer.loadText('a\n1')
  expect(importer.state().step).toBe('mapping')
  dispose()
})
test('angular', async () => {
  const injector = createEnvironmentInjector([], null as unknown as EnvironmentInjector)
  const importer = runInInjectionContext(injector, () => injectImporter({ fields }))
  await importer.loadText('a\n1')
  expect(importer.state().step).toBe('mapping')
  injector.destroy()
})
