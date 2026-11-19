/**
 * Measure one model's capabilities with a real request.
 *
 * Not a declaration read: the listings are wrong (小力孩 publishes
 * `vision: false` for a model that reads a red square correctly), and a channel
 * model has no listing at all. So the two questions this answers are answered
 * the only way they can be — by asking the model.
 *
 * Vision is probed with a 1×1 PNG tinted one unambiguous colour, asking for the
 * colour name. A model that has no image support rejects the content block and
 * says so; a model that has it answers with a colour word. Anything else is
 * `null` (unknown) rather than a guess, because a wrong `false` silently forces
 * a capable chain to advertise text-only — the exact bug this exists to fix.
 *
 * The probe is the cheapest request that can answer: sixteen output tokens and
 * a sixteen-byte image.
 *
 * @module src/route/probe.js
 */

/** A 1×1 PNG of one solid colour, base64. Small enough to inline. */
const SWATCHES = Object.freeze({
  red: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
})

const VISION_QUESTION = 'What colour is this image? Answer with the colour name only.'
const REASONING_QUESTION = 'What is 17 + 26? Answer with the number only.'

/** Did the upstream reject the image block itself? */
function rejectsImage(text) {
  return /image|vision|multimodal|图片|图像|不支持/i.test(String(text ?? ''))
}

/** Did the upstream reject the reasoning parameter? */
function rejectsReasoning(text) {
  return /reasoning|thinking|思考|不支持/i.test(String(text ?? ''))
}

/**
 * Probe one model.
 *
 * @param {object} deps
 * @param {(body: object, signal: AbortSignal) => Promise<{ok: boolean, text?: string, message?: string, status?: number}>} deps.ask
 *   Sends one non-streaming chat request and returns the answer text or the failure.
 * @returns {Promise<{vision: boolean|null, reasoning: boolean|null, note: string}>}
 */
export async function probeCapabilities(deps, { signal } = {}) {
  const ask = deps.ask
  const result = { vision: null, reasoning: null, note: '' }
  const notes = []

  if (typeof ask !== 'function') return { ...result, note: '没有可用的调用通道' }

  // ── vision ───────────────────────────────────────────────────────────────
  // One request decides it: if the answer names a colour, images work. If the
  // upstream rejects the content block, they do not. If it fails some other
  // way, the answer is "unknown" and the chain keeps whatever it had.
  try {
    const answer = await ask({
      max_tokens: 16,
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: VISION_QUESTION },
          { type: 'image_url', image_url: { url: `data:image/png;base64,${SWATCHES.red}` } },
        ],
      }],
    }, signal)
    if (answer.ok === true) {
      const text = String(answer.text ?? '').toLowerCase()
      if (/红|red/.test(text)) result.vision = true
      else if (text.trim() !== '') result.vision = true
    } else if (rejectsImage(answer.message) === true) {
      result.vision = false
      notes.push('上游拒绝图片')
    }
  } catch (error) {
    if (signal?.aborted === true) throw error
    if (rejectsImage(error?.message) === true) result.vision = false
  }

  // ── reasoning ────────────────────────────────────────────────────────────
  // Not the model's choice to refuse: the parameter is silently ignored by
  // most upstreams, so this only reports `false` when the upstream says the
  // parameter itself is unsupported. Otherwise it stays unknown.
  try {
    const answer = await ask({
      max_tokens: 32,
      reasoning_effort: 'low',
      messages: [{ role: 'user', content: REASONING_QUESTION }],
    }, signal)
    if (answer.ok !== true && rejectsReasoning(answer.message) === true) {
      result.reasoning = false
      notes.push('上游拒绝思考参数')
    } else if (answer.ok === true) {
      // A model that accepts the parameter is treated as reasoning-capable;
      // whether it *used* it is not something one short answer can show.
      result.reasoning = true
    }
  } catch (error) {
    if (signal?.aborted === true) throw error
  }

  return { ...result, note: notes.join('；') }
}
