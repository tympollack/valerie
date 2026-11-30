#!/usr/bin/env node
import { spawn } from "node:child_process"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import {
  formatAuditReport,
  parseViewports,
  runAudit,
} from "@digitalcanopy/ui/audit"

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(scriptDir, "..")

export function parseRoutes(rawRoutes) {
  return String(rawRoutes || "/,/settings,/admin/valerie/settings")
    .split(",")
    .map((route) => route.trim())
    .filter(Boolean)
    .map((route) =>
      route.startsWith("/") || route.startsWith("http") ? route : `/${route}`
    )
}

/** @param {Record<string, string | undefined>} [env] */
export function getUiAuditConfig(env = process.env) {
  const port = Number(env.UI_AUDIT_PORT || 3100)
  const baseUrl = (
    env.SUNSHADE_AUDIT_URL || `http://127.0.0.1:${port}`
  ).replace(/\/+$/, "")

  return {
    baseUrl,
    port: Number.isFinite(port) && port > 0 ? port : 3100,
    routes: parseRoutes(env.SUNSHADE_AUDIT_ROUTES),
    viewports: parseViewports(
      env.SUNSHADE_AUDIT_VIEWPORTS || "mobile:375x667,desktop:1280x800"
    ),
    json: env.SUNSHADE_AUDIT_JSON === "1" || env.SUNSHADE_AUDIT_JSON === "true",
    timeoutMs: Number(env.SUNSHADE_AUDIT_TIMEOUT || 20000),
    executablePath: env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    skipServer:
      env.SUNSHADE_AUDIT_SKIP_SERVER === "1" ||
      env.SUNSHADE_AUDIT_SKIP_SERVER === "true",
    distDir: env.UI_AUDIT_DIST_DIR || ".next-ui-audit",
  }
}

function nextBinPath() {
  return path.join(repoRoot, "node_modules", "next", "dist", "bin", "next")
}

function runNextBuild(distDir) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [nextBinPath(), "build"], {
      cwd: repoRoot,
      env: {
        ...process.env,
        NEXT_TELEMETRY_DISABLED: "1",
        NEXT_DIST_DIR: distDir,
      },
      stdio: ["ignore", "inherit", "inherit"],
    })

    child.once("error", reject)
    child.once("exit", (code) => {
      if (code === 0) {
        resolve()
      } else {
        reject(new Error(`Next.js production build exited with code ${code}`))
      }
    })
  })
}

function startProductionServer(port, distDir) {
  const serverOutput = []
  const child = spawn(
    process.execPath,
    [nextBinPath(), "start", "--hostname", "127.0.0.1", "--port", String(port)],
    {
      cwd: repoRoot,
      env: {
        ...process.env,
        NEXT_TELEMETRY_DISABLED: "1",
        NEXT_DIST_DIR: distDir,
      },
      stdio: ["ignore", "pipe", "pipe"],
    }
  )

  const capture = (chunk) => {
    serverOutput.push(chunk.toString())
    if (serverOutput.length > 80) serverOutput.shift()
  }
  child.stdout.on("data", capture)
  child.stderr.on("data", capture)

  return { child, serverOutput }
}

async function assertPortAvailable(baseUrl) {
  let occupied = false
  try {
    await fetch(baseUrl, {
      signal: AbortSignal.timeout(1500),
    })
    occupied = true
  } catch {
    occupied = false
  }

  if (occupied) {
    throw new Error(
      `Cannot start UI audit server because ${baseUrl} is already serving another process. Stop that server or set UI_AUDIT_PORT.`
    )
  }
}

async function waitForServer(baseUrl, child, serverOutput, timeoutMs = 120000) {
  const deadline = Date.now() + timeoutMs
  let lastError = null

  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(
        `Next.js production server exited with code ${child.exitCode}.\n${serverOutput.join("")}`
      )
    }

    try {
      await fetch(baseUrl, {
        signal: AbortSignal.timeout(30000),
      })
      return
    } catch (error) {
      lastError = error
    }

    await new Promise((resolve) => setTimeout(resolve, 500))
  }

  throw new Error(
    `Timed out waiting for ${baseUrl}: ${lastError instanceof Error ? lastError.message : "server did not respond"}`
  )
}

async function prewarmRoutes(config) {
  for (const route of config.routes) {
    if (route.startsWith("http")) continue
    const targetUrl = `${config.baseUrl}${route.startsWith("/") ? route : `/${route}`}`
    try {
      await fetch(targetUrl, {
        signal: AbortSignal.timeout(Math.max(30000, config.timeoutMs)),
      })
    } catch {
      continue
    }
  }
}

async function stopProductionServer(child) {
  if (child.exitCode !== null) return

  child.kill("SIGTERM")
  const exited = await Promise.race([
    new Promise((resolve) => child.once("exit", () => resolve(true))),
    new Promise((resolve) => setTimeout(() => resolve(false), 2500)),
  ])

  if (!exited && child.exitCode === null) {
    child.kill("SIGKILL")
  }
}

/** @param {Record<string, string | undefined>} [env] */
export async function runUiDefinitionOfDone(env = process.env) {
  const config = getUiAuditConfig(env)
  let server = null

  try {
    if (!config.skipServer) {
      await runNextBuild(config.distDir)
      await assertPortAvailable(config.baseUrl)
      server = startProductionServer(config.port, config.distDir)
      await waitForServer(config.baseUrl, server.child, server.serverOutput)
    }

    await prewarmRoutes(config)

    return await runAudit({
      url: config.baseUrl,
      routes: config.routes,
      viewports: config.viewports,
      json: config.json,
      timeoutMs: config.timeoutMs,
      executablePath: config.executablePath,
    })
  } finally {
    if (server) {
      await stopProductionServer(server.child)
    }
  }
}

export async function main() {
  const config = getUiAuditConfig(process.env)
  const report = await runUiDefinitionOfDone(process.env)

  if (config.json) {
    console.log(JSON.stringify(report, null, 2))
  } else {
    console.log(formatAuditReport(report))
  }

  return report.passed ? 0 : 1
}

const isMain = Boolean(
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
)

if (isMain) {
  main()
    .then((code) => {
      process.exitCode = code
    })
    .catch((error) => {
      console.error(
        `[dod:ui] ${error instanceof Error ? error.message : String(error)}`
      )
      process.exitCode = 1
    })
}
