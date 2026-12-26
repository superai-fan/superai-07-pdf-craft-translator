import { JSDOM } from 'jsdom'
import { populateGlobal } from 'vitest/environments'
import { afterAll } from 'vitest'

const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'http://localhost/', pretendToBeVisual: true,
})
const { keys, originals } = populateGlobal(globalThis, dom.window, { bindFunctions: true })
afterAll(() => {
  dom.window.close()
  for (const key of keys) delete globalThis[key]
  for (const [key, value] of originals) globalThis[key] = value
})
