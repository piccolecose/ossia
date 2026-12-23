/** Text and lines take the host page's colours, so the dashboard suits light and dark themes. */
export const css = `
.ossia { --a: #257de0; --b: #e76624; --line: color-mix(in srgb, currentColor 18%, transparent); font-size: 14px; line-height: 1.5; }
.ossia section { border-top: 1px solid var(--line); padding: 24px 0; }
.ossia header { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 16px; }
.ossia h2 { font-size: 18px; margin: 0; }
.ossia header p { margin: 0; opacity: .75; }
.ossia header form { margin-left: auto; }
.ossia button { font: inherit; color: inherit; background: none; border: 1px solid var(--line); border-radius: 6px; padding: 4px 12px; cursor: pointer; }
.ossia small { font-weight: 400; opacity: .75; }
.ossia-columns { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(320px, 100%), 1fr)); gap: 24px 48px; margin-top: 16px; }
.ossia table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
.ossia th, .ossia td { padding: 6px 0 6px 16px; text-align: right; font-weight: 400; border-bottom: 1px solid var(--line); }
.ossia th:first-child { text-align: left; padding-left: 0; }
.ossia tbody tr:first-child :is(th, td) { font-weight: 600; }
.ossia details tbody tr:first-child :is(th, td) { font-weight: 400; }
.ossia dl { margin: 16px 0; }
.ossia dl div { display: flex; gap: 16px; }
.ossia dt { flex: 0 0 120px; opacity: .75; }
.ossia dd { margin: 0; }
.ossia-quiet { opacity: .75; }
.ossia i { display: inline-block; width: 10px; height: 10px; border-radius: 50%; }
.ossia-a { background: var(--a); }
.ossia-b { background: var(--b); }
.ossia figure { margin: 0; }
.ossia figcaption { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 16px; margin-bottom: 8px; }
.ossia svg { width: 100%; height: auto; overflow: visible; }
.ossia svg text { font-size: 11px; fill: currentColor; opacity: .75; }
.ossia-grid { stroke: var(--line); }
.ossia-line-a, .ossia-line-b { fill: none; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
.ossia-line-a { stroke: var(--a); }
.ossia-line-b { stroke: var(--b); }
.ossia-day rect { fill: transparent; }
.ossia-day line { stroke: currentColor; opacity: 0; }
.ossia-day:hover line { opacity: .4; }
.ossia summary { cursor: pointer; margin-top: 8px; }
`
