# React import screen

The screen from the [demo](https://berbicanes.github.io/row-mend/). Copy `ImportWizard.tsx` and `ImportWizard.css` into your app and edit them freely.

```tsx
<ImportWizard
  fields={{
    fullName: { label: 'Full name', required: true },
    email: { label: 'Email', required: true, unique: true, schema: z.email() },
  }}
  onComplete={(rows) => saveCustomers(rows)}
/>
```

The colours are CSS variables at the top of the stylesheet.
