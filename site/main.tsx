import '@fontsource-variable/schibsted-grotesk'
import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { toCsv } from 'rowmend'
import { z } from 'zod'
import { download, ImportWizard } from '../examples/react/ImportWizard'
import { largeFile, sampleFile } from './sample'
import './site.css'

const REPO = 'https://github.com/berbicanes/row-mend'
const INSTALL = 'npm install rowmend'

const fields = {
  fullName: { label: 'Full name', aliases: ['customer name', 'name'], required: true },
  email: { label: 'Email', aliases: ['e-mail address'], required: true, unique: true, schema: z.email('This is not a full email address') },
  since: { label: 'Customer since', type: 'date', aliases: ['signup', 'start date'] },
  spend: { label: 'Yearly spend', type: 'number', aliases: ['spend', 'revenue'] },
  plan: {
    label: 'Plan', type: 'enum', aliases: ['subscription'],
    options: [{ value: 'free', label: 'Free' }, { value: 'pro', label: 'Pro' }, { value: 'premium', label: 'Premium' }, { value: 'team', label: 'Team' }],
  },
  newsletter: { label: 'Newsletter', type: 'boolean' },
} as const
const initial = sampleFile()

const MENDS = [
  ['Emial', 'email', 'Column names match despite typos, accents and casing. You can add aliases in any language.'],
  ['Ðorðe Kovaèeviæ', 'Đorđe Kovačević', 'Old Windows encodings from Excel are recognised, along with UTF-8 and UTF-16.'],
  ['1.250,50', '1250.5', 'The rest of the column shows which mark is the decimal.'],
  ['25.12.1990', "'1990-12-25'", 'Dates stay plain text, so no time zone can move them by a day.'],
  ['YES', 'true', 'Yes, no, 1, 0 and x become real booleans.'],
  ['03/04/2025', 'asks first', 'Nothing in the column settles it, so nobody’s data gets guessed.'],
] as const

const define = `const config = {
  fields: {
    fullName: { label: 'Full name', required: true },
    email: { required: true, unique: true, schema: z.email() },
    since: { type: 'date', aliases: ['signup'] },
    spend: { type: 'number' },
    plan: { type: 'enum', options: ['free', 'pro'] },
  },
  // rows: { fullName: string; email: string; since?: string;
  //         spend?: number; plan?: 'free' | 'pro' }[]
  onComplete: (rows) => saveCustomers(rows),
}`
const usage: Record<string, string> = {
  React: `import { useImporter } from 'rowmend/react'

const { state, getInputProps, validate } = useImporter(config)

return state.step === 'idle'
  ? <input {...getInputProps()} />
  : <YourColumns state={state} onNext={validate} />`,
  Vue: `<script setup lang="ts">
import { useImporter } from 'rowmend/vue'

const { state, loadFile } = useImporter(config)
</script>

<template>
  <input type="file" @change="loadFile(($event.target as HTMLInputElement).files?.[0])" />
  <p>{{ state.counts.invalid }} rows need fixing</p>
</template>`,
  Svelte: `<script lang="ts">
  import { importerStore } from 'rowmend/svelte'

  const importer = importerStore(config)
</script>

<input type="file"
  onchange={(e) => importer.loadFile(e.currentTarget.files?.[0])} />
<p>{$importer.counts.invalid} rows need fixing</p>`,
  Solid: `import { useImporter } from 'rowmend/solid'

const { state, loadFile } = useImporter(config)

return <>
  <input type="file" onChange={(e) => loadFile(e.target.files?.[0])} />
  <p>{state().counts.invalid} rows need fixing</p>
</>`,
  Angular: `import { injectImporter } from 'rowmend/angular'

@Component({
  template: \`
    <input type="file" #file (change)="importer.loadFile(file.files?.[0])" />
    <p>{{ importer.state().counts.invalid }} rows need fixing</p>\`,
})
export class ImportPage {
  importer = injectImporter(config)
}`,
  'No framework': `import { createImporter } from 'rowmend'

const importer = createImporter(config)
importer.subscribe(() => render(importer.getState()))

await importer.loadFile(file)
await importer.validate()
await importer.submit({ skipInvalid: true })`,
}

function App() {
  const [framework, setFramework] = useState('React')
  return (
    <>
      <header className="top band">
        <a className="mark" href="./">Rowmend</a>
        <nav aria-label="Main">
          <a href="#code">Code</a>
          <a href={`${REPO}#readme`}>Docs</a>
          <a href={REPO}>GitHub</a>
        </nav>
      </header>
      <main>
        <div className="hero band">
          <div className="pitch">
            <h1>Is 03/04/2025 in March or April?</h1>
            <div>
              <p>
                Many CSV importers pick one and carry on. Rowmend checks what the file proves, and asks when it can’t tell.
                It’s a TypeScript library for the import screen in your app.
              </p>
              <Copy text={INSTALL} />
            </div>
          </div>
          <div className="panel">
            <ImportWizard
              fields={fields}
              initialFile={initial}
              extras={(load) => (
                <div className="iw-actions">
                  <button type="button" onClick={() => load(sampleFile())}>Load the messy sample</button>
                  <button type="button" onClick={() => load(largeFile())}>Load 50,000 rows</button>
                </div>
              )}
              done={(rows) => (
                <>
                  <pre tabIndex={0} aria-label="First imported rows">{rows.slice(0, 3).map((r) => JSON.stringify(r, null, 2)).join(',\n')}</pre>
                  <div className="iw-actions">
                    <button
                      type="button"
                      className="iw-primary"
                      onClick={() => {
                        const keys = Object.keys(fields) as (keyof typeof fields)[]
                        download('clean.csv', toCsv([keys, ...rows.map((r) => keys.map((k) => r[k]))]))
                      }}
                    >
                      Download clean CSV
                    </button>
                  </div>
                </>
              )}
            />
          </div>
          <p className="aside">This is a live demo with made-up customers. Try your own file: it’s read in this tab and never uploaded.</p>
        </div>

        <section className="band reads">
          <h2>Messy in, typed out</h2>
          <div className="mends">
            <p className="ends" aria-hidden="true"><span>In the file</span><span>In your app</span></p>
            <ul>
              {MENDS.map(([from, to, why]) => (
                <li key={from} data-ask={to === 'asks first' || undefined}>
                  <code>{from}</code>
                  <span className="stitch"><span className="iw-hidden">becomes</span></span>
                  <code>{to}</code>
                  <p>{why}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="band code" id="code">
          <h2>You describe the fields. Your design stays yours.</h2>
          <p>Rowmend holds the state and the logic, and renders nothing. Validation works with Zod, Valibot, ArkType or any other Standard Schema library.</p>
          <div className="pair">
            <pre tabIndex={0} aria-label="Field definitions"><Code text={define} /></pre>
            <div>
              <div className="tabs" role="group" aria-label="Framework">
                {Object.keys(usage).map((name) => (
                  <button key={name} type="button" aria-pressed={name === framework} onClick={() => setFramework(name)}>{name}</button>
                ))}
              </div>
              <pre tabIndex={0} aria-label={`${framework} example`}><Code text={usage[framework]!} /></pre>
            </div>
          </div>
        </section>

        <section className="band start">
          <h2>Add it to your app</h2>
          <div className="ways">
            <div>
              <h3>Use the library</h3>
              <p>Draw the screen with your own components.</p>
              <Copy text={INSTALL} />
              <a href={`${REPO}#quick-start`}>Read the quick start</a>
            </div>
            <div>
              <h3>Copy this screen</h3>
              <p>The importer at the top of this page is one React file and one stylesheet. It works with a keyboard, too.</p>
              <a href={`${REPO}/tree/main/examples/react`}>Get the React component</a>
            </div>
          </div>
          <p className="facts">
            Free under the MIT license, with no runtime dependencies and no network requests. It doesn’t read legacy .xls or
            password-protected files.
          </p>
        </section>
      </main>
      <footer className="band">
        <span>Made by <a href="https://github.com/berbicanes">Anes Berbic</a></span>
        <a href={`${REPO}/issues`}>Report a file it gets wrong</a>
      </footer>
    </>
  )
}

/** Colours strings, comments and keywords. Enough for these short examples. */
function Code({ text }: { text: string }) {
  const parts = text.split(/(\/\/.*|'[^'\n]*'|"[^"\n]*"|\b(?:import|from|const|return|export|class|await|script|template|true)\b)/)
  return (
    <code>
      {parts.map((part, i) =>
        i % 2 ? <span key={i} className={part.startsWith('//') ? 'c' : /^['"]/.test(part) ? 's' : 'k'}>{part}</span> : part,
      )}
    </code>
  )
}

function Copy({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="copy">
      <code>{text}</code>
      <button
        type="button"
        onClick={async () => {
          await navigator.clipboard.writeText(text)
          setCopied(true)
          setTimeout(() => setCopied(false), 2000)
        }}
      >
        <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span>
      </button>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
