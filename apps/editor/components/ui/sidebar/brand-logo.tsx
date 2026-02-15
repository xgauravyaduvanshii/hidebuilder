'use client'

import { cn } from '@/lib/utils'

interface BrandLogoProps {
  className?: string
  size?: 'sm' | 'md' | 'lg'
  showLabel?: boolean
}

const SIZE_STYLES: Record<NonNullable<BrandLogoProps['size']>, string> = {
  sm: 'h-8 w-8 text-[10px]',
  md: 'h-10 w-10 text-xs',
  lg: 'h-14 w-14 text-base',
}

export function BrandLogo({ className, size = 'md', showLabel = false }: BrandLogoProps) {
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <div
        className={cn(
          'relative flex items-center justify-center rounded-xl border border-cyan-300/30 bg-[radial-gradient(circle_at_30%_20%,#22d3ee_0%,#0f172a_45%,#020617_100%)] font-bold text-cyan-100 tracking-wider shadow-[0_8px_24px_rgba(8,145,178,0.35)]',
          SIZE_STYLES[size],
        )}
      >
        HB
      </div>
      {showLabel && (
        <div className="leading-tight">
          <p className="font-semibold text-sm text-zinc-100">HideBuilder</p>
          <p className="text-[11px] text-zinc-400">by FlyingDarkDev</p>
        </div>
      )}
    </div>
  )
}
