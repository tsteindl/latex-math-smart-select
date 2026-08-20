import * as esbuild from 'esbuild'

const watch = process.argv.includes('--watch')
const smoke = process.argv.includes('--smoke')
const context = await esbuild.context({
  entryPoints: [smoke ? 'test/smoke.ts' : 'src/extension.ts'],
  bundle: true,
  external: ['vscode'],
  format: 'cjs',
  minify: !watch,
  outfile: smoke ? 'dist/smoke.js' : 'dist/extension.js',
  platform: 'node',
  sourcemap: true,
  target: 'node18'
})

if (watch) {
  await context.watch()
  console.log('Watching extension sources...')
} else {
  await context.rebuild()
  await context.dispose()
}
