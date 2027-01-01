import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { buildFourViewQaRequestBody, buildVisionRequestBody } from '../server/providers/vision.mjs'

const VALID_PNG_DATA_URL = `data:image/png;base64,${Buffer.alloc(2048, 5).toString('base64')}`
const CONFIG_URL = pathToFileURL(path.resolve('server/config.mjs')).href
const VISION_URL = pathToFileURL(path.resolve('server/providers/vision.mjs')).href

function inspectEnvVisionResolution(extraEnv = {}) {
  const env = { ...process.env }
  delete env.VISION_MODEL
  delete env.OPENAI_VISION_MODEL
  Object.assign(env, extraEnv)

  const script = `
    import { VISION_MODEL, OPENAI_VISION_MODEL } from ${JSON.stringify(CONFIG_URL)};
    import { resolveVisionConfig } from ${JSON.stringify(VISION_URL)};
    const cfg = resolveVisionConfig();
    console.log(JSON.stringify({ VISION_MODEL, OPENAI_VISION_MODEL, resolvedModel: cfg.model }));
  `

  const output = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: os.tmpdir(),
    env,
    encoding: 'utf8',
  })
  return JSON.parse(output.trim())
}

describe('Vision model defaults and request bodies', () => {
  it('defaults to gpt-6-luna when no vision model env var is set', () => {
    const result = inspectEnvVisionResolution()
    assert.equal(result.VISION_MODEL, 'gpt-6-luna')
    assert.equal(result.OPENAI_VISION_MODEL, 'gpt-6-luna')
    assert.equal(result.resolvedModel, 'gpt-6-luna')
  })

  it('omits temperature from both image analysis and 4-view QA request bodies', () => {
    const analyzeBody = buildVisionRequestBody(VALID_PNG_DATA_URL, 'specimen.png', 'gpt-6-luna')
    assert.equal(analyzeBody.model, 'gpt-6-luna')
    assert.equal(Object.hasOwn(analyzeBody, 'temperature'), false)
    assert.equal(analyzeBody.temperature, undefined)

    const qaBody = buildFourViewQaRequestBody(VALID_PNG_DATA_URL, 'Specimen', 'gpt-6-luna')
    assert.equal(qaBody.model, 'gpt-6-luna')
    assert.equal(Object.hasOwn(qaBody, 'temperature'), false)
    assert.equal(qaBody.temperature, undefined)
  })

  it('prefers user-configured VISION_MODEL over OPENAI_VISION_MODEL and default', () => {
    const withVisionModel = inspectEnvVisionResolution({
      VISION_MODEL: 'custom-vision-model',
      OPENAI_VISION_MODEL: 'legacy-vision-model',
    })
    assert.equal(withVisionModel.VISION_MODEL, 'custom-vision-model')
    assert.equal(withVisionModel.OPENAI_VISION_MODEL, 'custom-vision-model')
    assert.equal(withVisionModel.resolvedModel, 'custom-vision-model')

    const withLegacyOnly = inspectEnvVisionResolution({
      OPENAI_VISION_MODEL: 'legacy-vision-model',
    })
    assert.equal(withLegacyOnly.VISION_MODEL, 'legacy-vision-model')
    assert.equal(withLegacyOnly.resolvedModel, 'legacy-vision-model')
  })
})
