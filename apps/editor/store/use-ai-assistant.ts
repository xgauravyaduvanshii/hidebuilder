'use client'

import { create } from 'zustand'

export type AIProvider = 'openai' | 'anthropic' | 'gemini'
export type AIMessageRole = 'user' | 'assistant' | 'system'
export type AIPanelStyle = 'chat' | 'live-preview' | 'auto'
export type AIPreviewStatus =
  | 'streaming'
  | 'applied'
  | 'partial'
  | 'failed'
  | 'ready'
  | 'unavailable'

export type AIMessagePreview = {
  status: AIPreviewStatus
  imageDataUrl?: string
  note?: string
  updatedAt: number
}

export type AIMessageActionMeta = {
  planned: string[]
  applied: string[]
  failed: string[]
  parseError?: string
}

export type AIMessage = {
  id: string
  role: AIMessageRole
  content: string
  createdAt: number
  provider?: AIProvider
  actionMeta?: AIMessageActionMeta
  preview?: AIMessagePreview
  isError?: boolean
}

type AIModelMap = Record<AIProvider, string>

type AIAssistantState = {
  isPanelOpen: boolean
  isStreaming: boolean
  provider: AIProvider
  models: AIModelMap
  panelStyle: AIPanelStyle
  messages: AIMessage[]
  pendingPrompt: string | null
  error: string | null

  setPanelOpen: (open: boolean) => void
  togglePanel: () => void
  setPanelStyle: (style: AIPanelStyle) => void
  setProvider: (provider: AIProvider) => void
  setModel: (provider: AIProvider, model: string) => void
  setPendingPrompt: (prompt: string | null) => void

  setStreaming: (streaming: boolean) => void
  setError: (error: string | null) => void

  addMessage: (message: AIMessage) => void
  updateMessage: (id: string, patch: Partial<AIMessage>) => void
  clearMessages: () => void
}

const DEFAULT_MODELS: AIModelMap = {
  openai: 'gpt-4.1-mini',
  anthropic: 'claude-3-5-sonnet-latest',
  gemini: 'gemini-2.0-flash',
}

const useAIAssistant = create<AIAssistantState>()((set) => ({
  isPanelOpen: true,
  isStreaming: false,
  provider: 'openai',
  models: DEFAULT_MODELS,
  panelStyle: 'chat',
  messages: [],
  pendingPrompt: null,
  error: null,

  setPanelOpen: (open) => set({ isPanelOpen: open }),
  togglePanel: () => set((state) => ({ isPanelOpen: !state.isPanelOpen })),
  setPanelStyle: (panelStyle) => set({ panelStyle }),
  setProvider: (provider) => set({ provider }),
  setModel: (provider, model) =>
    set((state) => ({
      models: {
        ...state.models,
        [provider]: model,
      },
    })),
  setPendingPrompt: (pendingPrompt) => set({ pendingPrompt }),

  setStreaming: (isStreaming) => set({ isStreaming }),
  setError: (error) => set({ error }),

  addMessage: (message) =>
    set((state) => ({
      messages: [...state.messages, message],
    })),
  updateMessage: (id, patch) =>
    set((state) => ({
      messages: state.messages.map((message) =>
        message.id === id ? { ...message, ...patch } : message,
      ),
    })),
  clearMessages: () => set({ messages: [], error: null }),
}))

export default useAIAssistant
