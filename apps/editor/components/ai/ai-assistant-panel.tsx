'use client'

import {
  AlertCircle,
  Bot,
  Check,
  ChevronDown,
  Loader2,
  Send,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/primitives/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/primitives/dropdown-menu'
import {
  buildEditorContextSnapshot,
  type EditorAction,
  executeEditorActions,
  extractEditorActions,
} from '@/lib/ai/editor-actions'
import { cn } from '@/lib/utils'
import useAIAssistant, {
  type AIPanelStyle,
  type AIPreviewStatus,
  type AIProvider,
} from '@/store/use-ai-assistant'

type StreamChunk = {
  type: 'delta' | 'error' | 'done'
  text?: string
  message?: string
}

type ModelOption = {
  provider: AIProvider
  value: string
  label: string
  hint: string
}

const PROVIDER_LABELS: Record<AIProvider, string> = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  gemini: 'Gemini',
}

const PROVIDER_ACCENTS: Record<AIProvider, string> = {
  openai: 'from-emerald-400/25 to-emerald-600/10',
  anthropic: 'from-orange-400/25 to-orange-600/10',
  gemini: 'from-sky-400/25 to-blue-600/10',
}

const PROVIDER_ORDER: AIProvider[] = ['openai', 'anthropic', 'gemini']
const PANEL_STYLE_OPTIONS: Array<{ value: AIPanelStyle; label: string }> = [
  { value: 'chat', label: 'Chat' },
  { value: 'live-preview', label: 'Preview' },
  { value: 'auto', label: 'Auto' },
]

const MODEL_OPTIONS: ModelOption[] = [
  {
    provider: 'openai',
    value: 'gpt-4.1',
    label: 'GPT-4.1',
    hint: 'Best quality for complex tasks.',
  },
  {
    provider: 'openai',
    value: 'gpt-4.1-mini',
    label: 'GPT-4.1 Mini',
    hint: 'Balanced speed and quality.',
  },
  {
    provider: 'openai',
    value: 'gpt-4.1-nano',
    label: 'GPT-4.1 Nano',
    hint: 'Fastest low-cost model.',
  },
  {
    provider: 'openai',
    value: 'gpt-4o',
    label: 'GPT-4o',
    hint: 'Strong multimodal model.',
  },
  {
    provider: 'openai',
    value: 'gpt-4o-mini',
    label: 'GPT-4o Mini',
    hint: 'Fast, cost-efficient general model.',
  },
  {
    provider: 'anthropic',
    value: 'claude-3-7-sonnet-latest',
    label: 'Claude 3.7 Sonnet',
    hint: 'Strong coding and planning quality.',
  },
  {
    provider: 'anthropic',
    value: 'claude-3-5-sonnet-latest',
    label: 'Claude 3.5 Sonnet',
    hint: 'High quality general reasoning.',
  },
  {
    provider: 'anthropic',
    value: 'claude-3-5-haiku-latest',
    label: 'Claude 3.5 Haiku',
    hint: 'Fast and affordable.',
  },
  {
    provider: 'anthropic',
    value: 'claude-3-opus-20240229',
    label: 'Claude 3 Opus',
    hint: 'Large premium model.',
  },
  {
    provider: 'gemini',
    value: 'gemini-2.0-flash',
    label: 'Gemini 2.0 Flash',
    hint: 'Fast and strong default.',
  },
  {
    provider: 'gemini',
    value: 'gemini-2.0-flash-lite',
    label: 'Gemini 2.0 Flash Lite',
    hint: 'Lower latency and cost.',
  },
  {
    provider: 'gemini',
    value: 'gemini-1.5-pro',
    label: 'Gemini 1.5 Pro',
    hint: 'Long context model.',
  },
  {
    provider: 'gemini',
    value: 'gemini-1.5-flash',
    label: 'Gemini 1.5 Flash',
    hint: 'Efficient fast model.',
  },
]

const STARTER_PROMPTS = [
  'Switch to Structure mode and create a 6x4 slab.',
  'Create a rectangular zone called Living Room.',
  'Hide guides, show scans, and move camera to top view.',
]

function createMessageId(prefix: string) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

function summarizeError(error: unknown) {
  return error instanceof Error ? error.message : 'Unknown AI error.'
}

function stripEditorActionBlock(content: string) {
  const markerIndex = content.toLowerCase().indexOf('```editor-actions')
  if (markerIndex === -1) return content.trim()
  return content.slice(0, markerIndex).trim()
}

function humanizeActionType(type: string) {
  return type
    .replaceAll('_', ' ')
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase())
}

function formatActionPlanLine(action: EditorAction) {
  const type = typeof action.type === 'string' ? action.type : 'unknown'

  switch (type) {
    case 'set_phase':
      return `Set phase to "${String(action.phase ?? '')}".`
    case 'set_mode':
      return `Set mode to "${String(action.mode ?? '')}".`
    case 'set_tool':
      return `Set tool to "${String(action.tool ?? 'none')}".`
    case 'set_camera_mode':
      return `Set camera mode to "${String(action.cameraMode ?? '')}".`
    case 'set_level_mode':
      return `Set level mode to "${String(action.levelMode ?? '')}".`
    case 'set_wall_mode':
      return `Set wall mode to "${String(action.wallMode ?? '')}".`
    case 'set_show_scans':
      return `${action.visible ? 'Show' : 'Hide'} scans.`
    case 'set_show_guides':
      return `${action.visible ? 'Show' : 'Hide'} guides.`
    case 'camera_top_view':
      return 'Move camera to top view.'
    case 'camera_orbit':
      return `Orbit camera ${String(action.direction ?? 'cw')}.`
    case 'add_level':
      return `Add level "${String(action.name ?? 'Level')}".`
    case 'add_wall':
      return 'Add wall segment.'
    case 'add_slab':
      return 'Add slab.'
    case 'add_zone':
      return `Add zone "${String(action.name ?? 'Zone')}".`
    case 'add_roof':
      return 'Add roof.'
    case 'add_ceiling':
      return 'Add ceiling.'
    case 'delete_selected':
      return 'Delete selected nodes.'
    default:
      return `${humanizeActionType(type)}.`
  }
}

function toPreviewStatusLabel(status: AIPreviewStatus) {
  switch (status) {
    case 'streaming':
      return 'Generating'
    case 'applied':
      return 'Applied'
    case 'partial':
      return 'Partial'
    case 'failed':
      return 'Failed'
    case 'unavailable':
      return 'Unavailable'
    default:
      return 'Ready'
  }
}

function toPanelStyleLabel(style: AIPanelStyle) {
  if (style === 'live-preview') return 'Preview'
  if (style === 'auto') return 'Auto'
  return 'Chat'
}

function shouldUseAutoLivePreview(prompt: string) {
  return /(build|add|create|make|draw|edit|change|move|delete|wall|slab|zone|roof|ceiling|room|design|generate)/i.test(
    prompt,
  )
}

async function captureLivePreviewFrame(): Promise<string | null> {
  const canvas = document.querySelector('canvas')
  if (!(canvas instanceof HTMLCanvasElement)) return null

  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve())
  })

  try {
    return canvas.toDataURL('image/jpeg', 0.72)
  } catch {
    return null
  }
}

export function AIAssistantPanel() {
  const [prompt, setPrompt] = useState('')
  const [streamingDraft, setStreamingDraft] = useState('')
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const {
    isPanelOpen,
    isStreaming,
    provider,
    models,
    panelStyle,
    messages,
    pendingPrompt,
    error,
    setPanelOpen,
    setPanelStyle,
    setProvider,
    setModel,
    setPendingPrompt,
    setStreaming,
    setError,
    addMessage,
    updateMessage,
    clearMessages,
  } = useAIAssistant()

  const selectedModel = models[provider]
  const selectedProviderLabel = PROVIDER_LABELS[provider]

  const groupedModels = useMemo(
    () =>
      PROVIDER_ORDER.map((providerId) => ({
        providerId,
        options: MODEL_OPTIONS.filter((option) => option.provider === providerId),
      })),
    [],
  )

  const scrollVersion = `${messages.length}:${streamingDraft.length}:${isStreaming ? 1 : 0}`

  useEffect(() => {
    if (!scrollVersion) return
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' })
    }
  }, [scrollVersion])

  useEffect(() => {
    if (isPanelOpen) {
      requestAnimationFrame(() => {
        textareaRef.current?.focus()
      })
    }
  }, [isPanelOpen])

  useEffect(() => {
    if (!pendingPrompt) return
    setPanelOpen(true)
    setPrompt(pendingPrompt)
    setPendingPrompt(null)
    requestAnimationFrame(() => {
      textareaRef.current?.focus()
    })
  }, [pendingPrompt, setPanelOpen, setPendingPrompt])

  const canSubmit = prompt.trim().length > 0 && !isStreaming

  const statusLabel = useMemo(() => {
    if (isStreaming) return `Streaming with ${PROVIDER_LABELS[provider]}`
    if (error) return 'Last request failed'
    return `${PROVIDER_LABELS[provider]} ready`
  }, [isStreaming, provider, error])

  const handleModelSelect = (nextProvider: AIProvider, nextModel: string) => {
    if (nextProvider !== provider) {
      setProvider(nextProvider)
    }
    setModel(nextProvider, nextModel)
  }

  const handleSend = async (rawPrompt?: string) => {
    const text = (rawPrompt ?? prompt).trim()
    if (!text || isStreaming) return

    const userMessageId = createMessageId('user')
    const assistantMessageId = createMessageId('assistant')
    const stateBeforeSend = useAIAssistant.getState()
    const enableLivePreview =
      stateBeforeSend.panelStyle === 'live-preview' ||
      (stateBeforeSend.panelStyle === 'auto' && shouldUseAutoLivePreview(text))

    const userMessage = {
      id: userMessageId,
      role: 'user' as const,
      content: text,
      createdAt: Date.now(),
      provider,
    }

    addMessage(userMessage)
    addMessage({
      id: assistantMessageId,
      role: 'assistant',
      content: '',
      createdAt: Date.now(),
      provider,
      preview: enableLivePreview
        ? {
            status: 'streaming',
            note: 'Generating response...',
            updatedAt: Date.now(),
          }
        : undefined,
    })

    setPrompt('')
    setError(null)
    setStreaming(true)
    setStreamingDraft('')

    let finalAssistantText = ''
    let previewCaptureTimer: number | null = null
    let previewCaptureInFlight = false
    let previewCaptureMisses = 0

    const updatePreview = async (status: AIPreviewStatus, note: string) => {
      if (!enableLivePreview || previewCaptureInFlight) return
      previewCaptureInFlight = true

      try {
        const imageDataUrl = await captureLivePreviewFrame()
        if (!imageDataUrl) {
          previewCaptureMisses += 1
          if (previewCaptureMisses >= 3) {
            updateMessage(assistantMessageId, {
              preview: {
                status: 'unavailable',
                note: 'Live preview unavailable in this browser context.',
                updatedAt: Date.now(),
              },
            })
          }
          return
        }

        previewCaptureMisses = 0
        updateMessage(assistantMessageId, {
          preview: {
            status,
            imageDataUrl,
            note,
            updatedAt: Date.now(),
          },
        })
      } finally {
        previewCaptureInFlight = false
      }
    }

    try {
      if (enableLivePreview) {
        void updatePreview('streaming', 'Generating response...')
        previewCaptureTimer = window.setInterval(() => {
          void updatePreview('streaming', 'Generating response...')
        }, 1100)
      }

      const outboundMessages = [...stateBeforeSend.messages, userMessage].map((message) => ({
        role: message.role,
        content: message.content,
      }))

      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          provider,
          model: selectedModel,
          messages: outboundMessages,
          context: buildEditorContextSnapshot(),
        }),
      })

      if (!response.ok) {
        const failedBody = await response.text()
        throw new Error(failedBody || `Request failed with status ${response.status}`)
      }

      if (!response.body) {
        throw new Error('The AI endpoint returned no stream body.')
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let eventLines: string[] = []

      const flushEvent = () => {
        if (eventLines.length === 0) return

        const dataLines = eventLines
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trimStart())
        eventLines = []
        if (dataLines.length === 0) return

        const payload = dataLines.join('\n')
        const chunk = JSON.parse(payload) as StreamChunk

        if (chunk.type === 'delta' && chunk.text) {
          finalAssistantText += chunk.text
          setStreamingDraft(finalAssistantText)
          updateMessage(assistantMessageId, { content: finalAssistantText })
        } else if (chunk.type === 'error') {
          throw new Error(chunk.message || 'Streaming error from provider.')
        }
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
            flushEvent()
          } else {
            eventLines.push(line)
          }
        }
      }

      const tail = decoder.decode()
      if (tail) buffer += tail
      if (buffer.trim().length > 0) eventLines.push(buffer.trim())
      flushEvent()

      if (previewCaptureTimer !== null) {
        window.clearInterval(previewCaptureTimer)
        previewCaptureTimer = null
      }

      const { cleanContent, actions, parseError } = extractEditorActions(finalAssistantText)
      const actionPlan = actions.map((action) => formatActionPlanLine(action))
      const executionSummary =
        actions.length > 0 ? executeEditorActions(actions) : { applied: [], failed: [] }

      const hasActionFailures = executionSummary.failed.length > 0 || Boolean(parseError)
      const hasActionSuccess = executionSummary.applied.length > 0
      const previewStatus: AIPreviewStatus = hasActionFailures
        ? hasActionSuccess
          ? 'partial'
          : 'failed'
        : actions.length > 0
          ? 'applied'
          : 'ready'
      const previewNote =
        previewStatus === 'applied'
          ? 'Scene updated from AI actions.'
          : previewStatus === 'partial'
            ? 'Some actions applied, some failed.'
            : previewStatus === 'failed'
              ? 'Actions failed. Check error details.'
              : 'Response completed.'

      const assistantContent = stripEditorActionBlock(cleanContent || finalAssistantText)
      const fallbackAssistantText =
        actions.length > 0 ? 'Done. I applied scene updates.' : finalAssistantText || 'Done.'

      updateMessage(assistantMessageId, {
        content: assistantContent || fallbackAssistantText,
        actionMeta:
          actionPlan.length > 0 ||
          executionSummary.applied.length > 0 ||
          executionSummary.failed.length > 0 ||
          Boolean(parseError)
            ? {
                planned: actionPlan,
                applied: executionSummary.applied,
                failed: executionSummary.failed,
                parseError: parseError ?? undefined,
              }
            : undefined,
      })

      await updatePreview(previewStatus, previewNote)
    } catch (sendError) {
      if (previewCaptureTimer !== null) {
        window.clearInterval(previewCaptureTimer)
        previewCaptureTimer = null
      }

      const message = summarizeError(sendError)
      setError(message)

      updateMessage(assistantMessageId, {
        content: `Error: ${message}`,
        isError: true,
        ...(enableLivePreview
          ? {
              preview: {
                status: 'failed',
                note: 'AI request failed.',
                updatedAt: Date.now(),
              },
            }
          : {}),
      })

      await updatePreview('failed', 'AI request failed.')
    } finally {
      if (previewCaptureTimer !== null) {
        window.clearInterval(previewCaptureTimer)
      }
      setStreaming(false)
      setStreamingDraft('')
    }
  }

  const handlePromptKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault()
      handleSend()
    }
  }

  return (
    <AnimatePresence>
      {isPanelOpen && (
        <motion.aside
          animate={{ opacity: 1, x: 0 }}
          className={cn(
            'pointer-events-auto fixed top-14 right-4 bottom-2 z-[45] w-[340px] overflow-hidden rounded-2xl border border-white/10',
            'bg-[#060b16]/95 shadow-[0_26px_90px_rgba(3,9,20,0.7)] backdrop-blur-xl',
            'max-md:top-14 max-md:right-3 max-md:bottom-16 max-md:left-3 max-md:w-auto',
          )}
          exit={{ opacity: 0, x: 28 }}
          initial={{ opacity: 0, x: 28 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
        >
          <div
            className={cn(
              'pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b',
              PROVIDER_ACCENTS[provider],
            )}
          />

          <div className="relative flex h-full flex-col">
            <header className="border-white/10 border-b px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <div className="rounded-lg border border-white/20 bg-black/30 p-1.5 text-cyan-200">
                      <Wand2 className="h-4 w-4" />
                    </div>
                    <h2 className="font-semibold text-sm text-white">AI Studio</h2>
                  </div>
                  <p className={cn('mt-1 text-xs', error ? 'text-rose-300' : 'text-zinc-400')}>
                    {statusLabel}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    className="h-8 w-8 text-zinc-300 hover:text-white"
                    onClick={clearMessages}
                    size="icon"
                    type="button"
                    variant="ghost"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                  <Button
                    className="h-8 w-8 text-zinc-300 hover:text-white"
                    onClick={() => setPanelOpen(false)}
                    size="icon"
                    type="button"
                    variant="ghost"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
              {messages.length === 0 && (
                <div className="rounded-xl border border-dashed border-white/15 bg-black/20 p-3">
                  <div className="flex items-center gap-2 text-zinc-200">
                    <Sparkles className="h-4 w-4 text-cyan-300" />
                    <p className="font-medium text-sm">Ask AI to design, edit, or control tools</p>
                  </div>
                  <div className="mt-3 flex flex-col gap-1.5">
                    {STARTER_PROMPTS.map((starter) => (
                      <button
                        className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-2 text-left text-xs text-zinc-300 transition-colors hover:bg-white/10"
                        key={starter}
                        onClick={() => {
                          setPrompt(starter)
                          textareaRef.current?.focus()
                        }}
                        type="button"
                      >
                        {starter}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                {messages.map((message) => {
                  const isAssistant = message.role === 'assistant'
                  const isUser = message.role === 'user'
                  const messageProvider = message.provider ?? provider
                  const messageContent = isAssistant
                    ? stripEditorActionBlock(message.content)
                    : message.content
                  const actionMeta = message.actionMeta
                  const showActionMeta = Boolean(
                    actionMeta &&
                      (actionMeta.planned.length > 0 ||
                        actionMeta.applied.length > 0 ||
                        actionMeta.failed.length > 0 ||
                        actionMeta.parseError),
                  )
                  const showLivePreview = Boolean(
                    isAssistant &&
                      (panelStyle === 'live-preview' || panelStyle === 'auto') &&
                      message.preview,
                  )
                  const previewTone =
                    message.preview?.status === 'failed'
                      ? 'text-rose-200'
                      : message.preview?.status === 'partial'
                        ? 'text-amber-200'
                        : message.preview?.status === 'applied'
                          ? 'text-emerald-200'
                          : 'text-cyan-200'

                  return (
                    <div
                      className={cn(
                        'max-w-[94%] rounded-xl border px-3 py-2 text-sm leading-relaxed whitespace-pre-wrap',
                        isUser &&
                          'ml-auto border-cyan-400/25 bg-[linear-gradient(135deg,rgba(34,211,238,0.22),rgba(8,145,178,0.15))] text-cyan-50',
                        isAssistant && 'mr-auto border-white/10 bg-black/35 text-zinc-100',
                        message.isError && 'border-rose-500/40 bg-rose-500/10 text-rose-100',
                      )}
                      key={message.id}
                    >
                      <div className="mb-1 flex items-center gap-1.5 text-[10px] tracking-wide text-zinc-400 uppercase">
                        {isUser ? (
                          <span>You</span>
                        ) : (
                          <>
                            <Bot className="h-3 w-3" />
                            <span>{PROVIDER_LABELS[messageProvider]}</span>
                          </>
                        )}
                      </div>
                      {messageContent ? (
                        <div>{messageContent}</div>
                      ) : (
                        isAssistant && (
                          <div className="text-sm text-zinc-400">
                            {isStreaming ? 'Generating response...' : 'Applied scene updates.'}
                          </div>
                        )
                      )}

                      {showLivePreview && (
                        <div className="mt-2 overflow-hidden rounded-xl border border-cyan-400/25 bg-[#030812]/90">
                          <div className="flex items-center justify-between border-cyan-400/20 border-b px-2.5 py-1.5">
                            <p className="text-[10px] font-semibold tracking-wide text-cyan-200/80 uppercase">
                              Live Preview
                            </p>
                            <div
                              className={cn(
                                'flex items-center gap-1 text-[10px] uppercase',
                                previewTone,
                              )}
                            >
                              {message.preview?.status === 'streaming' && (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              )}
                              <span>
                                {toPreviewStatusLabel(message.preview?.status ?? 'ready')}
                              </span>
                            </div>
                          </div>
                          <div className="relative aspect-[16/9] w-full overflow-hidden bg-black/60">
                            {message.preview?.imageDataUrl ? (
                              <img
                                alt="Live scene preview"
                                className="h-full w-full object-cover"
                                src={message.preview.imageDataUrl}
                              />
                            ) : (
                              <div className="flex h-full items-center justify-center px-3 text-center text-[11px] text-zinc-500">
                                Waiting for canvas preview...
                              </div>
                            )}
                          </div>
                          {message.preview?.note && (
                            <div className="border-cyan-400/15 border-t px-2.5 py-1.5 text-[10px] text-zinc-400">
                              {message.preview.note}
                            </div>
                          )}
                        </div>
                      )}

                      {showActionMeta && actionMeta && (
                        <div className="mt-2 space-y-1.5">
                          {actionMeta.planned.length > 0 && (
                            <div className="rounded-lg border border-cyan-400/20 bg-cyan-500/8 p-2">
                              <p className="text-[10px] font-semibold tracking-wide text-cyan-200 uppercase">
                                AI Plan
                              </p>
                              <div className="mt-1 space-y-1">
                                {actionMeta.planned.map((line, index) => (
                                  <p
                                    className="text-xs text-zinc-200"
                                    key={`plan-${index}-${line}`}
                                  >
                                    {line}
                                  </p>
                                ))}
                              </div>
                            </div>
                          )}
                          {actionMeta.applied.length > 0 && (
                            <div className="rounded-lg border border-emerald-400/20 bg-emerald-500/10 p-2">
                              <p className="text-[10px] font-semibold tracking-wide text-emerald-200 uppercase">
                                Actions Applied
                              </p>
                              <div className="mt-1 space-y-1">
                                {actionMeta.applied.map((line, index) => (
                                  <p
                                    className="text-xs text-zinc-200"
                                    key={`applied-${index}-${line}`}
                                  >
                                    {line}
                                  </p>
                                ))}
                              </div>
                            </div>
                          )}
                          {(actionMeta.failed.length > 0 || actionMeta.parseError) && (
                            <div className="rounded-lg border border-rose-400/25 bg-rose-500/10 p-2">
                              <p className="text-[10px] font-semibold tracking-wide text-rose-200 uppercase">
                                Action Errors
                              </p>
                              <div className="mt-1 space-y-1">
                                {actionMeta.failed.map((line, index) => (
                                  <p
                                    className="text-xs text-rose-100"
                                    key={`failed-${index}-${line}`}
                                  >
                                    {line}
                                  </p>
                                ))}
                                {actionMeta.parseError && (
                                  <p className="text-xs text-rose-100">{actionMeta.parseError}</p>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>

              <div ref={messagesEndRef} />
            </div>

            {error && (
              <div className="mx-4 mb-2 flex items-start gap-2 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-100">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <footer className="border-white/10 border-t px-3 py-1.5">
              <div className="rounded-xl border border-white/10 bg-black/30 p-1">
                <textarea
                  className="min-h-[52px] w-full resize-none border-none bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500 outline-none"
                  onChange={(event) => setPrompt(event.target.value)}
                  onKeyDown={handlePromptKeyDown}
                  placeholder="Describe what to build or change... (Ctrl/Cmd + Enter to send)"
                  ref={textareaRef}
                  value={prompt}
                />

                <div className="mt-1 flex items-center gap-1.5">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        className={cn(
                          'w-[96px] shrink-0 rounded-xl border px-2.5 py-2 text-left text-[11px] transition-colors',
                          'border-cyan-400/35 bg-[linear-gradient(160deg,rgba(12,31,46,0.95),rgba(5,15,26,0.96))] text-zinc-100',
                          'shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] hover:border-cyan-300/55',
                          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/35',
                        )}
                        type="button"
                      >
                        <span className="flex items-center justify-between gap-1.5">
                          <span className="truncate font-semibold">
                            {toPanelStyleLabel(panelStyle)}
                          </span>
                          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-cyan-200/85" />
                        </span>
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="start"
                      className={cn(
                        'min-w-[174px] rounded-2xl border p-1.5',
                        'border-cyan-400/35 bg-[#07142a]/96 text-zinc-100 backdrop-blur-xl',
                        'shadow-[0_18px_55px_rgba(2,10,25,0.7)]',
                      )}
                      sideOffset={8}
                    >
                      <DropdownMenuLabel className="px-2.5 py-1 text-[10px] font-semibold tracking-[0.11em] text-cyan-200/80 uppercase">
                        View Mode
                      </DropdownMenuLabel>
                      {PANEL_STYLE_OPTIONS.map((styleOption) => {
                        const isSelected = panelStyle === styleOption.value

                        return (
                          <DropdownMenuItem
                            className={cn(
                              'cursor-pointer rounded-xl px-2.5 py-2 text-xs transition-colors',
                              'focus:bg-cyan-400/20 focus:text-cyan-50',
                              isSelected
                                ? 'border border-cyan-300/35 bg-cyan-500/14 text-cyan-100'
                                : 'border border-transparent text-zinc-200 hover:bg-white/7',
                            )}
                            key={styleOption.value}
                            onSelect={() => setPanelStyle(styleOption.value)}
                          >
                            <span className="truncate">{styleOption.label}</span>
                            {isSelected && <Check className="ml-auto h-3.5 w-3.5 text-cyan-200" />}
                          </DropdownMenuItem>
                        )
                      })}
                    </DropdownMenuContent>
                  </DropdownMenu>

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        className={cn(
                          'w-[124px] shrink-0 rounded-xl border px-2.5 py-2 text-left text-[11px] transition-colors',
                          'border-cyan-400/35 bg-[linear-gradient(160deg,rgba(12,31,46,0.95),rgba(5,15,26,0.96))] text-zinc-100',
                          'shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] hover:border-cyan-300/55',
                          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/35',
                        )}
                        type="button"
                      >
                        <span className="flex items-center justify-between gap-1.5">
                          <span className="truncate font-semibold">{selectedProviderLabel}</span>
                          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-cyan-200/85" />
                        </span>
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="start"
                      className={cn(
                        'min-w-[250px] rounded-2xl border p-1.5',
                        'border-cyan-400/35 bg-[#07142a]/96 text-zinc-100 backdrop-blur-xl',
                        'shadow-[0_18px_55px_rgba(2,10,25,0.7)]',
                      )}
                      sideOffset={8}
                    >
                      {groupedModels.map((group, index) => (
                        <div key={group.providerId}>
                          {index > 0 && <DropdownMenuSeparator className="bg-cyan-400/20" />}
                          <DropdownMenuLabel className="px-2.5 py-1 text-[10px] font-semibold tracking-[0.11em] text-cyan-200/80 uppercase">
                            {PROVIDER_LABELS[group.providerId]}
                          </DropdownMenuLabel>
                          <div className="space-y-0.5">
                            {group.options.map((option) => {
                              const isSelected =
                                option.provider === provider && option.value === selectedModel

                              return (
                                <DropdownMenuItem
                                  className={cn(
                                    'cursor-pointer rounded-xl px-2.5 py-2 text-xs transition-colors',
                                    'focus:bg-cyan-400/20 focus:text-cyan-50',
                                    isSelected
                                      ? 'border border-cyan-300/35 bg-cyan-500/14 text-cyan-100'
                                      : 'border border-transparent text-zinc-200 hover:bg-white/7',
                                  )}
                                  key={`${option.provider}:${option.value}`}
                                  onSelect={() => handleModelSelect(option.provider, option.value)}
                                >
                                  <span className="truncate">{option.label}</span>
                                  {isSelected && (
                                    <Check className="ml-auto h-3.5 w-3.5 text-cyan-200" />
                                  )}
                                </DropdownMenuItem>
                              )
                            })}
                          </div>
                        </div>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>

                  <Button
                    className="h-8 gap-1.5 rounded-xl bg-cyan-500 px-3 font-semibold text-black hover:bg-cyan-400"
                    disabled={!canSubmit}
                    onClick={() => handleSend()}
                    size="sm"
                    type="button"
                  >
                    {isStreaming ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    Send
                  </Button>
                </div>
              </div>
            </footer>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  )
}
