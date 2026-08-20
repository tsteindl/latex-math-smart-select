import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { downloadAndUnzipVSCode, resolveCliArgsFromVSCodeExecutablePath } from '@vscode/test-electron'

const here = dirname(fileURLToPath(import.meta.url))
const extensionDevelopmentPath = resolve(here, '..')
const extensionTestsPath = join(extensionDevelopmentPath, 'dist', 'smoke.js')
const withLatexWorkshop = process.argv.includes('--with-latex-workshop')

async function findVSCode() {
  if (process.env.VSCODE_EXECUTABLE_PATH) {
    return process.env.VSCODE_EXECUTABLE_PATH
  }
  return downloadAndUnzipVSCode(process.env.VSCODE_TEST_VERSION ?? '1.131.0')
}

const profile = await mkdtemp(join(tmpdir(), 'latex-math-smart-select-'))
const workshopExtensions = join(extensionDevelopmentPath, '.vscode-test', 'extensions-workshop')
const emptyExtensions = join(extensionDevelopmentPath, '.vscode-test', 'extensions-empty')
const isolatedExtensions = withLatexWorkshop ? workshopExtensions : emptyExtensions
const launchArgs = [
  `--extensionDevelopmentPath=${extensionDevelopmentPath}`,
  `--extensionTestsPath=${extensionTestsPath}`,
  `--user-data-dir=${profile}`,
  `--extensions-dir=${isolatedExtensions}`,
  '--disable-gpu',
  '--skip-release-notes',
  '--skip-welcome',
  '--new-window'
]
if (!withLatexWorkshop) {
  launchArgs.push('--disable-extensions')
}

try {
  const vscodeExecutable = await findVSCode()
  await mkdir(isolatedExtensions, { recursive: true })
  if (withLatexWorkshop) {
    const [cli, ...cliArguments] = resolveCliArgsFromVSCodeExecutablePath(vscodeExecutable, { reuseMachineInstall: true })
    if (!cli) {
      throw new Error('Could not resolve the VS Code extension-management CLI.')
    }
    const installExitCode = await new Promise((resolveExit, reject) => {
      const child = spawn(cli, [
        ...cliArguments,
        `--extensions-dir=${workshopExtensions}`,
        `--user-data-dir=${profile}`,
        '--install-extension',
        'james-yu.latex-workshop',
        '--force'
      ], {
        shell: process.platform === 'win32',
        stdio: 'inherit',
        windowsHide: true
      })
      child.once('error', reject)
      child.once('exit', (code) => resolveExit(code ?? 1))
    })
    if (installExitCode !== 0) {
      throw new Error(`Installing LaTeX Workshop for the smoke test exited with code ${installExitCode}.`)
    }
  }
  const exitCode = await new Promise((resolveExit, reject) => {
    const childEnvironment = { ...process.env }
    delete childEnvironment.ELECTRON_RUN_AS_NODE
    if (withLatexWorkshop) {
      childEnvironment.LATEX_SMART_SELECT_EXPECT_WORKSHOP = '1'
    }
    const child = spawn(vscodeExecutable, launchArgs, {
      env: childEnvironment,
      stdio: 'inherit',
      windowsHide: true
    })
    child.once('error', reject)
    child.once('exit', (code) => resolveExit(code ?? 1))
  })
  if (exitCode !== 0) {
    throw new Error(`VS Code smoke test exited with code ${exitCode}.`)
  }
} finally {
  try {
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 })
  } catch (error) {
    console.warn(`Could not immediately remove the temporary VS Code profile: ${String(error)}`)
  }
}
