import { build } from 'esbuild'

/** The results page for the sample test, as HTML. */
export async function renderDashboard(): Promise<string> {
  // It is a server component. Rendering it outside Next.js needs a stand-in for `connection()`.
  await build({
    stdin: {
      contents: `
        import { renderToReadableStream } from 'react-dom/server'
        import { Dashboard } from './src/dashboard/index.tsx'
        import { sample } from './test/sample.ts'
        const ossia = { authorize: async () => true, reports: async () => [sample] }
        const stream = await renderToReadableStream(<Dashboard ossia={ossia} />)
        await stream.allReady
        export default await new Response(stream).text()`,
      loader: 'tsx',
      resolveDir: '.',
    },
    bundle: true,
    outfile: 'node_modules/.cache/ossia-dashboard.mjs',
    external: ['react', 'react-dom'],
    platform: 'node',
    format: 'esm',
    jsx: 'automatic',
    logLevel: 'error',
    plugins: [
      {
        name: 'next-server',
        setup(plugin) {
          plugin.onResolve({ filter: /^next\/server$/ }, () => ({
            path: 'next/server',
            namespace: 'stand-in',
          }))
          plugin.onLoad({ filter: /.*/, namespace: 'stand-in' }, () => ({
            contents: 'export const connection = async () => {}',
          }))
        },
      },
    ],
  })
  const { default: html } = (await import(`${process.cwd()}/node_modules/.cache/ossia-dashboard.mjs`)) as {
    default: string
  }
  return html
}
