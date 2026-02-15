'use client'

import { Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/primitives/button'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/primitives/tooltip'
import { cn } from '@/lib/utils'
import useAIAssistant from '@/store/use-ai-assistant'

export function AIToggle() {
  const isPanelOpen = useAIAssistant((state) => state.isPanelOpen)
  const togglePanel = useAIAssistant((state) => state.togglePanel)

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          className={cn(
            'h-8 w-8 text-zinc-400 transition-all',
            isPanelOpen
              ? 'bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-500/40'
              : 'hover:text-cyan-300',
          )}
          onClick={togglePanel}
          size="icon"
          variant="ghost"
        >
          <Sparkles className={cn('h-4 w-4', isPanelOpen && 'text-cyan-200')} />
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        <p>{isPanelOpen ? 'Close AI panel' : 'Open AI panel'}</p>
      </TooltipContent>
    </Tooltip>
  )
}
