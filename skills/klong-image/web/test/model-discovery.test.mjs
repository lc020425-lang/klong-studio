import assert from 'node:assert/strict'
import test from 'node:test'
import { imageModelProtocol, partitionModels } from '../src/imageModels.ts'

test('Gemini-qualified Banana uses generateContent; plain OpenAI image aliases retain their protocol', () => {
  assert.equal(imageModelProtocol('gemini-nano-banana-2.1'), 'gemini')
  assert.equal(imageModelProtocol('nano-banana-pro-preview'), 'openai')
  assert.equal(imageModelProtocol('gpt-image-2'), 'openai')
})

test('separates embedding models from chat and recognizes explicitly listed image and video models', () => {
  const ids = ['gemini-flash-latest', 'gemini-embedding-001', 'gemini-embedding-2', 'gemini-embedding-2-preview']
  const rows = ids.map(id => ({ id, supported_endpoint_types: ['gemini', 'openai'] }))
  const result = partitionModels([...rows, 'imagen-4.0-generate-001', 'veo-3.1-generate-preview',
    { id: 'visual-alias', output_modalities: ['image'] }, { id: 'vector-alias', type: 'embedding' }])
  assert.deepEqual(result.chat_models, ['gemini-flash-latest'])
  assert.deepEqual(result.embedding_models, [...ids.slice(1), 'vector-alias'])
  assert.deepEqual(result.image_models, ['imagen-4.0-generate-001', 'visual-alias'])
  assert.deepEqual(result.video_models, ['veo-3.1-generate-preview'])
})
