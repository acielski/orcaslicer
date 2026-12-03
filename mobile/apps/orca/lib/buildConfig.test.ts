import { createRequire } from 'node:module'
import { afterEach, expect, test, vi } from 'vitest'

const require = createRequire(import.meta.url)
const withDevelopmentTeam = require('../plugins/with-development-team.js')

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

async function config() {
  const { default: makeConfig } = await import('../app.config.ts')
  return makeConfig({
    config: { name: 'OrcaSlicer', slug: 'orcaslicer', version: '0.2.1' },
    projectRoot: process.cwd(),
    staticConfigPath: null,
    packageJsonPath: 'package.json',
  })
}

test('fork development identity and widget opt-out reach the generated Expo config', async () => {
  vi.stubEnv('APP_VARIANT', 'development')
  vi.stubEnv('APP_BUNDLE_ID', 'io.github.acielski.orcaslicer.dev')
  vi.stubEnv('APP_ENABLE_WIDGETS', '0')
  vi.stubEnv('APP_ENABLE_MEMORY_ENTITLEMENTS', '0')
  const app = await config()
  expect(app.ios?.bundleIdentifier).toBe('io.github.acielski.orcaslicer.dev')
  expect(app.extra?.widgets).toBe(false)
  expect(app.ios?.entitlements).toEqual({})
  expect(app.plugins?.some((p) => Array.isArray(p) && p[0] === 'expo-widgets')).toBe(false)
  expect(app.plugins).toContain('./plugins/with-development-team')
})

test('beta widget identity follows the supplied app identity; file identifiers stay stable', async () => {
  vi.stubEnv('APP_VARIANT', 'beta')
  vi.stubEnv('APP_BUNDLE_ID', 'io.example.slicer')
  vi.stubEnv('APP_ENABLE_WIDGETS', '1')
  const app = await config()
  expect(app.ios?.bundleIdentifier).toBe('io.example.slicer.beta')
  const widget = app.plugins?.find((p) => Array.isArray(p) && p[0] === 'expo-widgets')
  expect(widget).toEqual([
    'expo-widgets',
    expect.objectContaining({
      bundleIdentifier: 'io.example.slicer.beta.ExpoWidgetsTarget',
      groupIdentifier: 'group.io.example.slicer.beta',
    }),
  ])
  expect(app.ios?.infoPlist?.UTImportedTypeDeclarations).toContainEqual(
    expect.objectContaining({ UTTypeIdentifier: 'io.github.angelohub.orcaslicer.3mf' }),
  )
})

test('invalid signing identity fails before prebuild', async () => {
  vi.stubEnv('APP_BUNDLE_ID', 'not a bundle id')
  await expect(config()).rejects.toThrow('APP_BUNDLE_ID')
})

test('existing release identity and capabilities remain the defaults', async () => {
  vi.stubEnv('APP_VARIANT', 'production')
  vi.stubEnv('APP_BUNDLE_ID', undefined)
  vi.stubEnv('APP_ENABLE_WIDGETS', undefined)
  vi.stubEnv('APP_ENABLE_MEMORY_ENTITLEMENTS', undefined)
  const app = await config()
  expect(app.ios?.bundleIdentifier).toBe('io.github.angelohub.orcaslicer')
  expect(app.extra?.widgets).toBe(true)
  expect(app.ios?.entitlements).toEqual({
    'com.apple.developer.kernel.increased-memory-limit': true,
    'com.apple.developer.kernel.extended-virtual-addressing': true,
  })
})

test('team remains unconfigured when the contributor supplies none', () => {
  vi.stubEnv('APPLE_TEAM_ID', undefined)
  const app = { name: 'OrcaSlicer', slug: 'orcaslicer' }
  expect(withDevelopmentTeam(app)).toBe(app)
})

test('environment team overrides plugin defaults on app and extension targets', async () => {
  vi.stubEnv('APPLE_TEAM_ID', 'OWNTEAM123')
  const app = withDevelopmentTeam({}, { appleTeamId: 'UPSTREAM12' })
  const appSettings = { PRODUCT_BUNDLE_IDENTIFIER: 'io.example.slicer' }
  const extensionSettings = { PRODUCT_BUNDLE_IDENTIFIER: 'io.example.slicer.widget' }
  const projectSettings = { SDKROOT: 'iphoneos' }
  await app.mods.ios.xcodeproj({
    modRequest: { platform: 'ios', modName: 'xcodeproj' },
    modResults: {
      pbxXCBuildConfigurationSection: () => ({
        app: { buildSettings: appSettings },
        app_comment: 'Release',
        extension: { buildSettings: extensionSettings },
        project: { buildSettings: projectSettings },
      }),
    },
  })
  expect(appSettings).toEqual(expect.objectContaining({ DEVELOPMENT_TEAM: 'OWNTEAM123' }))
  expect(extensionSettings).toEqual(expect.objectContaining({ DEVELOPMENT_TEAM: 'OWNTEAM123' }))
  expect(projectSettings).not.toHaveProperty('DEVELOPMENT_TEAM')
})
