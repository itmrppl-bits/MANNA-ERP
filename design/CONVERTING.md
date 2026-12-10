# Turning a design screen into a React page

Project: `C:\MANNA DEVELOPES\MANNA ERP` (Vite + React 18 + TypeScript + react-router-dom 6).
Each screen's design is `design/<Name>.dc.html`. The page goes in `src/pages/<Name>.tsx`
(a stub is already there; overwrite it), default export a component of the same name.
Exception: `design/Main.dc.html` is `src/pages/Dashboard.tsx` (done; use it as the worked example).

## The .dc.html format
- Inside `<x-dc>` is the markup. Skip the `<helmet>` (its CSS is already `src/styles/theme.css`),
  the `<nav aria-label="Main menu">` sidebar, and the top bar (branch select, bell, user) —
  `src/components/AppLayout.tsx` draws those. Convert only what is inside `<main …>`; the layout
  already wraps your page in `<main className="page">` (flex column, gap 22px), so return a fragment.
- `<script type="text/x-dc">` holds a `Component` class: `this.state` → `useState`, `renderVals()`
  values → plain JS in the component. `{{ x }}` is a value from renderVals. `<sc-for list as>` →
  `.map()`, `<sc-if value>` → conditional. `onClick="{{ fn }}"` → `onClick={fn}`.
- Every interactive state in the script (tabs, toggles, filters, dialogs, selections) must work.

## Rules
- Match the design exactly: same words, numbers, colours, sizes, order. Inline `style="a:b"` →
  `style={{ a: 'b' }}` (camelCase, numbers for px where natural). Keep class names
  (`card btn btn2 in lbl tag tb nav r crumb sec`) as `className`. Prefer CSS variables from
  theme.css where a colour matches one (e.g. `#E2E8F0` → `var(--line)`), otherwise keep the hex.
- Links: `X.dc.html` → `<Link to={PATHS.X}>` from `src/paths.ts` (read it). `Main.dc.html` →
  `PATHS.Main`. Reports aging → `PATHS.ReportsAging`. `SignIn.dc.html` → `PATHS.SignIn`.
  An `<a class="btn" href=…>` stays a Link with the class. Buttons that only do something stay `<button type="button">`.
- Use the shared helpers in `src/components/ui.tsx` (read it): `PageHeader` (h1 + crumbs + actions),
  `Tag` (tones: amber #FEF3C7, violet #EDE9FE, blue #DBEAFE, green #DCFCE7, red #FEE2E2, gray #F1F5F9 —
  pick by background; if a tag colour is not one of these, use `<span className="tag" style=…>`),
  `Tabs`, `Segmented`, `Banner`, `FieldGrid` + `fieldLabel`, `TableBox`, `Kpi`, icons, `inr()`.
  Do NOT edit `ui.tsx`, `paths.ts`, `App.tsx`, `AppLayout.tsx`, `session.tsx`, `theme.css`, or any page
  not assigned to you. If you need a helper several of your pages share, put it in
  `src/components/<your-group>.tsx` (only you write it).
- Sample data (table rows, document lines, lists, KPI values) goes in `src/data/<camelCaseName>.ts`
  as typed exported arrays/objects, so it can be swapped for SAP reads later. Static labels stay in the page.
- Form inputs: use `defaultValue` (uncontrolled) unless the script makes them interactive. Keep every
  `<label htmlFor>`/`id` pair, `aria-*` attributes, `role`s. `class`→`className`, `for`→`htmlFor`,
  `readonly`→`readOnly`, `colspan`→`colSpan`, `<input value>` → `defaultValue`, `<select>` with a
  chosen option → `defaultValue`, `<textarea>text</textarea>` → `defaultValue`, `checked` → `defaultChecked`.
- No new npm packages. No `any`. `noUnusedLocals` is on.
- When done, run `npx tsc -b` from the project folder and fix every error in your files.
  Do not run `npm run dev` or a browser.
