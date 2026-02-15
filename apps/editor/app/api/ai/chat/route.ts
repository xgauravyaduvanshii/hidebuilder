import { type NextRequest, NextResponse } from 'next/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Provider = 'openai' | 'anthropic' | 'gemini'
type ChatRole = 'system' | 'user' | 'assistant'
type ChatMessage = { role: ChatRole; content: string }

type StreamPayload =
  | { type: 'delta'; text: string }
  | { type: 'error'; message: string }
  | { type: 'done' }

const DEFAULT_MODELS: Record<Provider, string> = {
  openai: 'gpt-4.1-mini',
  anthropic: 'claude-3-5-sonnet-latest',
  gemini: 'gemini-2.0-flash',
}

const BASE_SYSTEM_PROMPT = `
You are HideBuilder AI Copilot for a 3D building editor.
Be concise, practical, and specific.

When the user asks to change the editor scene/state, include actions in a dedicated block:
\`\`\`editor-actions
{"actions":[{"type":"set_phase","phase":"structure"}]}
\`\`\`

Action format rules:
- Return valid JSON.
- The block must contain only JSON.
- Use one "actions" array.
- Supported actions:
  set_phase, set_mode, set_tool,
  set_camera_mode, set_level_mode, set_wall_mode,
  set_show_scans, set_show_guides,
  camera_top_view, camera_orbit,
  add_level, add_wall, add_slab, add_zone, add_roof, add_ceiling,
  delete_selected
- Valid values:
  - set_phase.phase: "site" | "structure" | "furnish"
  - set_mode.mode: "select" | "edit" | "delete" | "build"
  - set_tool.tool: null | "property-line" | "wall" | "room" | "custom-room" | "slab" | "ceiling" | "roof" | "column" | "stair" | "item" | "zone"
  - set_camera_mode.cameraMode: "perspective" | "orthographic"
  - set_level_mode.levelMode: "stacked" | "exploded" | "solo" | "manual"
  - set_wall_mode.wallMode: "up" | "cutaway" | "down"
- For geometry actions, provide explicit numeric coordinates.
- If creating walls/zones/slabs/roofs/ceilings, prefer geometry actions (add_wall/add_zone/add_slab/add_roof/add_ceiling) instead of guessing unsupported UI tool names.
- For zone creation requests, use add_zone and do NOT set mode "zone".
- For rectangle requests, do NOT use tool "rectangle"; use add_slab/add_zone with explicit points.
- If the user gives short intent like "build wall in center", "add slab 6x4", "make square", infer missing details from current context and proceed.
- If a geometry action misses points, you may provide:
  - add_wall with center + length + direction
  - add_slab/add_zone/add_ceiling with center + width + depth (+ shape:"square" when needed)
- If request is ambiguous and cannot be safely inferred (e.g. "add window" without location), ask concise clarification questions:
  - Ask maximum 2 questions.
  - Use numbered options when possible.
  - Do NOT include editor-actions block while asking questions.
- Always state assumptions briefly before action block when auto-filling details.

If no editor change is requested, do not include the editor-actions block.
`

const encoder = new TextEncoder()

function asProvider(value: unknown): Provider | null {
  return value === 'openai' || value === 'anthropic' || value === 'gemini' ? value : null
}

function sanitizeMessages(value: unknown): ChatMessage[] {
  if (!Array.isArray(value)) return []

  return value
    .filter(
      (message): message is ChatMessage =>
        typeof message === 'object' &&
        message !== null &&
        'role' in message &&
        'content' in message &&
        (message.role === 'system' || message.role === 'user' || message.role === 'assistant') &&
        typeof message.content === 'string',
    )
    .map((message) => ({
      role: message.role,
      content: message.content.trim(),
    }))
    .filter((message) => message.content.length > 0)
}

function getApiKey(provider: Provider): string | null {
  if (provider === 'openai') return process.env.OPENAI_API_KEY ?? null
  if (provider === 'anthropic') return process.env.ANTHROPIC_API_KEY ?? null
  return (
    process.env.GEMINI_API_KEY ??
    process.env.GOOGLE_API_KEY ??
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ??
    null
  )
}

function tryParseJson<T>(value: string): T | null {
  try {
    return JSON.parse(value) as T
  } catch {
    return null
  }
}

async function extractErrorMessage(response: Response) {
  const body = await response.text()
  const parsed = tryParseJson<{ error?: { message?: string } }>(body)
  return parsed?.error?.message || body || `Request failed with ${response.status}`
}

type SSEEvent = {
  event: string
  data: string
}

async function consumeSSE(
  stream: ReadableStream<Uint8Array>,
  onEvent: (event: SSEEvent) => Promise<void> | void,
) {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let eventLines: string[] = []

  const flushEvent = async () => {
    if (eventLines.length === 0) return

    let eventName = 'message'
    const dataLines: string[] = []

    for (const line of eventLines) {
      if (line.startsWith(':')) continue
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim()
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart())
      }
    }

    eventLines = []
    if (dataLines.length === 0) return

    await onEvent({
      event: eventName,
      data: dataLines.join('\n'),
    })
  }

  while (true) {
    const { done, value } = await reader.read()
    if (done) break

    buffer += decoder.decode(value, { stream: true })

    while (true) {
      const newlineIndex = buffer.indexOf('\n')
      if (newlineIndex === -1) break

      const rawLine = buffer.slice(0, newlineIndex)
      buffer = buffer.slice(newlineIndex + 1)
      const line = rawLine.replace(/\r$/, '')

      if (line === '') {
        await flushEvent()
      } else {
        eventLines.push(line)
      }
    }
  }

  const tail = decoder.decode()
  if (tail) buffer += tail
  if (buffer.trim().length > 0) eventLines.push(buffer.trim())
  await flushEvent()
}

async function streamOpenAI({
  apiKey,
  model,
  messages,
  send,
}: {
  apiKey: string
  model: string
  messages: ChatMessage[]
  send: (payload: StreamPayload) => void
}) {
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      stream: true,
      temperature: 0.4,
      messages,
    }),
  })

  if (!response.ok || !response.body) {
    throw new Error(await extractErrorMessage(response))
  }

  await consumeSSE(response.body, async ({ data }) => {
    if (data === '[DONE]') return

    const parsed = tryParseJson<{
      choices?: Array<{ delta?: { content?: string } }>
      error?: { message?: string }
    }>(data)
    if (parsed?.error?.message) {
      throw new Error(parsed.error.message)
    }

    const token = parsed?.choices?.[0]?.delta?.content
    if (typeof token === 'string' && token.length > 0) {
      send({ type: 'delta', text: token })
    }
  })
}

async function streamAnthropic({
  apiKey,
  model,
  messages,
  system,
  send,
}: {
  apiKey: string
  model: string
  messages: ChatMessage[]
  system: string
  send: (payload: StreamPayload) => void
}) {
  const anthropicMessages = messages
    .filter((message) => message.role === 'user' || message.role === 'assistant')
    .map((message) => ({
      role: message.role,
      content: message.content,
    }))

  if (!anthropicMessages.some((message) => message.role === 'user')) {
    anthropicMessages.push({
      role: 'user',
      content: 'Please continue.',
    })
  }

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: 1400,
      temperature: 0.4,
      stream: true,
      system,
      messages: anthropicMessages,
    }),
  })

  if (!response.ok || !response.body) {
    throw new Error(await extractErrorMessage(response))
  }

  await consumeSSE(response.body, async ({ data }) => {
    if (data === '[DONE]') return

    const parsed = tryParseJson<{
      type?: string
      delta?: { text?: string }
      error?: { message?: string }
    }>(data)

    if (parsed?.error?.message) {
      throw new Error(parsed.error.message)
    }

    if (parsed?.type === 'content_block_delta' && typeof parsed.delta?.text === 'string') {
      send({ type: 'delta', text: parsed.delta.text })
    }
  })
}

async function streamGemini({
  apiKey,
  model,
  messages,
  system,
  send,
}: {
  apiKey: string
  model: string
  messages: ChatMessage[]
  system: string
  send: (payload: StreamPayload) => void
}) {
  const geminiMessages = messages
    .filter((message) => message.role !== 'system')
    .map((message) => ({
      role: message.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: message.content }],
    }))

  if (!geminiMessages.some((message) => message.role === 'user')) {
    geminiMessages.push({
      role: 'user',
      parts: [{ text: 'Please continue.' }],
    })
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${apiKey}`
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: system }],
      },
      contents: geminiMessages,
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 1400,
      },
    }),
  })

  if (!response.ok || !response.body) {
    throw new Error(await extractErrorMessage(response))
  }

  let emittedText = ''

  await consumeSSE(response.body, async ({ data }) => {
    if (data === '[DONE]') return

    const parsed = tryParseJson<{
      error?: { message?: string }
      candidates?: Array<{
        content?: {
          parts?: Array<{
            text?: string
          }>
        }
      }>
    }>(data)

    if (parsed?.error?.message) {
      throw new Error(parsed.error.message)
    }

    const text = parsed?.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('')

    if (!text) return

    if (text.startsWith(emittedText)) {
      const delta = text.slice(emittedText.length)
      emittedText = text
      if (delta) send({ type: 'delta', text: delta })
      return
    }

    emittedText += text
    send({ type: 'delta', text })
  })
}

export async function POST(request: NextRequest) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 })
  }

  const provider = asProvider((body as { provider?: unknown })?.provider)
  if (!provider) {
    return NextResponse.json(
      { error: 'Invalid provider. Use openai, anthropic, or gemini.' },
      { status: 400 },
    )
  }

  const messages = sanitizeMessages((body as { messages?: unknown })?.messages)
  if (messages.length === 0) {
    return NextResponse.json({ error: 'No messages provided.' }, { status: 400 })
  }

  const modelFromBody = (body as { model?: unknown })?.model
  const model =
    typeof modelFromBody === 'string' && modelFromBody.trim()
      ? modelFromBody.trim()
      : DEFAULT_MODELS[provider]
  const context =
    typeof (body as { context?: unknown })?.context === 'string'
      ? (body as { context?: string }).context?.trim()
      : ''

  const apiKey = getApiKey(provider)
  if (!apiKey) {
    const missingEnv =
      provider === 'openai'
        ? 'OPENAI_API_KEY'
        : provider === 'anthropic'
          ? 'ANTHROPIC_API_KEY'
          : 'GEMINI_API_KEY (or GOOGLE_API_KEY / GOOGLE_GENERATIVE_AI_API_KEY)'

    return NextResponse.json(
      {
        error: `Missing ${missingEnv}.`,
      },
      { status: 500 },
    )
  }

  const systemPrompt = context
    ? `${BASE_SYSTEM_PROMPT}\n\nCurrent editor context:\n${context}`
    : BASE_SYSTEM_PROMPT

  const providerMessages: ChatMessage[] = [
    {
      role: 'system',
      content: systemPrompt,
    },
    ...messages.slice(-24),
  ]

  const stream = new ReadableStream({
    start(controller) {
      const send = (payload: StreamPayload) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`))
      }

      ;(async () => {
        try {
          if (provider === 'openai') {
            await streamOpenAI({
              apiKey,
              model,
              messages: providerMessages,
              send,
            })
          } else if (provider === 'anthropic') {
            await streamAnthropic({
              apiKey,
              model,
              messages: providerMessages,
              system: systemPrompt,
              send,
            })
          } else {
            await streamGemini({
              apiKey,
              model,
              messages: providerMessages,
              system: systemPrompt,
              send,
            })
          }

          send({ type: 'done' })
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Unexpected AI streaming error.'
          send({ type: 'error', message })
        } finally {
          controller.close()
        }
      })()
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  })
}
