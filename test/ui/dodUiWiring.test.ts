import { describe, expect, it } from "vitest"
import fs from "node:fs"
import path from "node:path"
import { getUiAuditConfig, parseRoutes } from "../../scripts/dod-ui.mjs"

describe("UI Definition of Done audit wiring", () => {
  it("uses representative civic surface routes by default", () => {
    expect(parseRoutes(undefined)).toEqual([
      "/",
      "/settings",
      "/admin/valerie/settings",
    ])
  })

  it("normalizes configured routes and audit options", () => {
    const config = getUiAuditConfig({
      UI_AUDIT_PORT: "3210",
      SUNSHADE_AUDIT_ROUTES: "settings,/admin/valerie/settings",
      SUNSHADE_AUDIT_VIEWPORTS: "mobile:390x844",
      SUNSHADE_AUDIT_TIMEOUT: "12345",
    })

    expect(config.baseUrl).toBe("http://127.0.0.1:3210")
    expect(config.routes).toEqual(["/settings", "/admin/valerie/settings"])
    expect(config.viewports).toEqual([
      { name: "mobile", width: 390, height: 844 },
    ])
    expect(config.timeoutMs).toBe(12345)
    expect(config.skipServer).toBe(false)
  })

  it("exposes the npm entrypoint and PR safety net", () => {
    const root = process.cwd()
    const packageJson = JSON.parse(
      fs.readFileSync(path.join(root, "package.json"), "utf8")
    )
    const workflow = fs.readFileSync(
      path.join(root, ".github", "workflows", "ui-dod.yml"),
      "utf8"
    )

    expect(packageJson.scripts["dod:ui"]).toBe("node scripts/dod-ui.mjs")
    expect(workflow).toContain("pull_request:")
    expect(workflow).toContain("- staging")
    expect(workflow).toContain("npm run dod:ui")
  })
})
