# Rowmend: product requirements

## Problem

Business apps have to accept other people's spreadsheets. The files arrive with odd encodings, title rows, renamed columns, mixed formats and missing values. Teams either write the import flow themselves, adopt a widget that looks unlike their app, or pay for a hosted service that receives their customers' data.

The worst failures are silent. `03/04/2025` can be 3 April or March 4. `1.234` can be one thousand or just over one. An importer that picks one without saying so writes wrong data that nobody notices until much later.

## Who it is for

1. **Developers** adding import to a web app who want to keep their own design.
2. **People importing a file**, who know the data but not what a delimiter or an encoding is.

## Promise

Rowmend never settles an ambiguous date or number quietly. It detects what the file proves, and reports what it cannot prove.

## Requirements

| # | Requirement | Accepted when |
|---|---|---|
| R1 | Read CSV, TSV, pasted cells and .xlsx | Fixtures from different writers load with no options |
| R2 | Detect delimiter, encoding and header row | Semicolon, tab, UTF-16, Windows-1250 and title-row files map correctly |
| R3 | Match columns to fields | Exact, alias, accent, casing and typo matches work, and no column is used twice |
| R4 | Convert text, numbers, dates, booleans and options | Values are typed, and dates are never shifted by a time zone |
| R5 | Flag ambiguity | A column that can be read two ways has `ambiguous: true` until settled |
| R6 | Validate with any Standard Schema library | Zod and Valibot are both tested, including async schemas |
| R7 | Fix rows in place | Edit, replace everywhere, remove and undo re-check affected rows and duplicates |
| R8 | Return typed rows | The output type is inferred from the field definitions |
| R9 | Report what is wrong | Invalid rows export to CSV that is safe to open in Excel |
| R10 | Work in any framework | Plain core, with adapters for React, Vue, Svelte, Solid and Angular |
| R11 | Stay responsive | 100,000 rows validate in slices, with progress |
| R12 | Keep data local | No network calls and no runtime dependencies |
| R13 | Offer a starting point | A complete, accessible React screen that can be copied |

## Not in scope

- Legacy `.xls`, `.ods` and password-protected files
- Writing Excel files
- A hosted service, accounts or storage
- Guessing with a language model

## Alternatives

ImportCSV and react-sheet-mapper offer headless importing for React. HelloCSV and react-spreadsheet-import ship a finished interface. Flatfile, OneSchema and Dromo are commercial. Papa Parse parses CSV and leaves the rest to you. Rowmend differs in the promise above, the framework-free core and the lack of dependencies.

## Risks

- **Matching picks a wrong column.** Every match is shown with sample values before anything is validated.
- **Limits of in-browser memory.** Defaults stop at 50 MB and 200,000 rows, and both can be changed.
- **Teams import once and move on.** The API has to be learnable from the README alone.
