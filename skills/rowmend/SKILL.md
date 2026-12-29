---
name: rowmend
description: Add CSV or Excel import to a web app with the rowmend library. Use when building or fixing a file import, bulk upload, column mapping or spreadsheet validation screen in TypeScript.
---

# Adding an import with rowmend

1. Check whether `rowmend` is installed. If not:
   `npm install https://github.com/berbicanes/row-mend/releases/latest/download/rowmend.tgz`
2. Find the type or table the rows are saved to, and define one field per column people can import. Reuse the project's Zod, Valibot or ArkType schemas in `schema`.
3. Pick the entry point: `rowmend/react`, `/vue`, `/solid` (`useImporter`), `/svelte` (`importerStore`), `/angular` (`injectImporter`) or `rowmend` (`createImporter`).
4. For React with no design to follow, copy `examples/react/ImportWizard.tsx` and `.css` from the repository. Otherwise build the screens from the app's own components.
5. Validate again on the server. The browser check can be bypassed.

## Screens by `state.step`

- `idle`: file input and drop area. Show `state.error`.
- `mapping`: one row per field with a column select and sample values. Show `state.warnings`. For each entry in `state.formats` with `ambiguous: true`, ask the person and call `setFormat`. Then `validate()`.
- `validating`: `state.progress`, from 0 to 1.
- `review`: editable cells using `row.raw`, problems from `row.issues`, totals from `state.counts`. Then `submit()`.
- `done`: confirm how many rows were saved.

## Rules

- Never pass `allowAmbiguous: true` just to make `validate()` run. Ask the person, or set `order` or `decimal` on the field if the format is known for certain.
- Dates are `YYYY-MM-DD` strings. Don't convert them with `new Date(value)` and local getters, which can shift the day.
- Use a string field for phone numbers, postcodes and long ids, so leading zeros and digits survive.
- `submit()` rejects when rows are invalid or `onComplete` throws. Catch it. `state.error` holds the `onComplete` message.
- Commit cell edits on blur or Enter, not on each key press. Each `setCell` is one undo step.
- Only render a page of rows at a time. Files can have 200,000.
