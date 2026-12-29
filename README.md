# Rowmend

CSV and Excel import for TypeScript apps that asks before it guesses.

**[Try the live demo](https://berbicanes.github.io/row-mend/)** with the messy sample or a file of your own. Files stay in your browser.

`03/04/2025` can be 3 April or March 4. `1.234` can be a thousand or a bit more than one. Rowmend looks at the whole column for proof. If there isn't any, it tells you, and won't continue until someone settles it.

- **Headless.** You get state and actions, and draw the screen yourself. There's a [ready React screen](examples/react) to copy if you'd rather not start from zero.
- **Works anywhere.** Plain TypeScript core with adapters for React, Vue, Svelte, Solid and Angular. It runs in Node too.
- **Your validator.** Zod, Valibot, ArkType or any other [Standard Schema](https://standardschema.dev) library.
- **Typed rows.** The result type comes from your field definitions.
- **No dependencies, no network requests.** The Excel reader only loads when someone picks an Excel file.

## Install

```sh
npm install https://github.com/berbicanes/row-mend/releases/latest/download/rowmend.tgz
```

ESM only. Needs a current browser, or Node 20.12 and up.

## Quick start

```ts
import { createImporter } from 'rowmend'
import { z } from 'zod'

const importer = createImporter({
  fields: {
    fullName: { label: 'Full name', aliases: ['customer name'], required: true },
    email: { required: true, unique: true, schema: z.email() },
    since: { type: 'date', aliases: ['signup'] },
    spend: { type: 'number' },
    plan: { type: 'enum', options: ['free', 'pro'] },
  },
  onComplete: (rows) => saveCustomers(rows),
})

await importer.loadFile(file)       // reads the file and matches columns
importer.getState().formats         // { since: { order: 'dmy', ambiguous: true, example: '03/04/2025' } }
importer.setFormat('since', { order: 'dmy' })
await importer.validate()           // checks every row
importer.setCell(3, 'email', 'ana@example.com')
await importer.submit()             // typed rows, also passed to onComplete
```

`rows` is typed as:

```ts
{ fullName: string; email: string; since?: string; spend?: number; plan?: 'free' | 'pro' }[]
```

## Frameworks

Every adapter returns the same actions. Only the way you read state differs.

| Import | Call | Read state |
|---|---|---|
| `rowmend/react` | `useImporter(config)` | `state` |
| `rowmend/vue` | `useImporter(config)` | `state.value`, or `state` in templates |
| `rowmend/svelte` | `importerStore(config)` | `$importer` |
| `rowmend/solid` | `useImporter(config)` | `state()` |
| `rowmend/angular` | `injectImporter(config)` | `importer.state()` |
| `rowmend` | `createImporter(config)` | `getState()` and `subscribe(listener)` |

The React hook also gives you `getInputProps()`, `getDropzoneProps()` and `isDragging`.

## Fields

| Option | Meaning |
|---|---|
| `type` | `'string'` (default), `'number'`, `'date'`, `'boolean'` or `'enum'` |
| `label`, `aliases` | Names used to match columns. Case, accents and small typos don't matter. |
| `required` | Needs a column, and a value in every row |
| `unique` | Flags repeats of an earlier value |
| `schema` | Runs on the converted value when the cell isn't empty. Can be async and can transform. |
| `options` | For enums: strings, or `{ value, label, aliases }` |
| `decimal`, `order` | Skip detection when you already know the format |

Dates come out as `YYYY-MM-DD` text, never a `Date`, so a time zone can't shift the day. A time of day in the cell is dropped. Whole numbers too long for JavaScript to hold exactly are reported as errors, so use a string field for long ids.

## Steps

`state.step` moves through `idle`, `parsing`, `mapping`, `validating`, `review`, `submitting` and `done`.

**Mapping**

| Action | What it does |
|---|---|
| `setMapping(field, column)` | Picks a column by index, or `null` for none |
| `setFormat(field, { decimal })` or `{ order }` | Settles an ambiguous column |
| `setHeaderRow(index)`, `setDelimiter(char)`, `setEncoding(name)`, `selectSheet(name)` | Correct what was detected |
| `validate()` | Checks all rows. Throws if a required field or a format is unsettled. |

`state.columns` has names and sample values. `state.missing` lists required fields without a column. Show `state.warnings` too: they say when a file looks broken, for example when rows have more cells than the header. Pass `validate({ allowAmbiguous: true })` to accept the best guess anyway.

**Review**

| Action | What it does |
|---|---|
| `setCell(rowId, field, text)` | Edits one cell and rechecks the row |
| `replaceAll(field, from, to)` | Fixes the same value everywhere |
| `removeRows(ids)`, `undo()` | Up to 50 steps back |
| `errorReport()` | CSV of the bad rows and their problems |
| `back()` | Returns to mapping and drops the edits |
| `submit({ skipInvalid })` | Returns clean rows. Throws if problems remain, unless you skip them. |

Each row in `state.rows` has `id`, `number` (as shown in the spreadsheet), `raw`, `values` and `issues`. `state.counts` has the totals.

If `onComplete` throws, the importer goes back to review with `state.error` set and `submit()` rejects, so nothing is lost and the person can try again.

## Checks across fields

```ts
createImporter({
  fields: { from: { type: 'date', required: true }, to: { type: 'date', required: true } },
  validateRow: (row) => (row.from > row.to ? [{ field: 'to', message: 'Ends before it starts' }] : undefined),
})
```

It runs when every cell in the row is fine, and it can be async.

## Your own wording

Pass `messages` to replace any built-in text:

```ts
messages: { required: (label) => `${label} fehlt` }
```

## Limits

- Defaults are 50 MB and 200,000 rows. Change them with `maxBytes` and `maxRows`.
- It doesn't read `.xls`, `.ods` or password-protected files.
- Month names are read in English only.
- Everything is held in memory. For millions of rows, use a server pipeline.
- Browser checks are for people's convenience. Validate again on your server.

## AI coding tools

[`skills/rowmend/SKILL.md`](skills/rowmend/SKILL.md) teaches a coding agent to add Rowmend properly. For Claude Code, copy that folder to `.claude/skills/`.

## Contributing

If it gets a file wrong, [open an issue](https://github.com/berbicanes/row-mend/issues) with a few made-up rows that show it. Please don't attach real customer data.

```sh
pnpm install
pnpm site    # the demo, with live reload
pnpm check   # types, tests and builds
pnpm e2e     # browser tests, needs Chrome
```

The plan behind it is in [docs/PRD.md](docs/PRD.md).

MIT © Anes Berbic
