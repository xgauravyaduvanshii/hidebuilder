'use client'

import { useEffect, useState } from 'react'

const isDarkModeEnabled = () => {
  if (typeof document === 'undefined') {
    return false
  }
  return document.documentElement.classList.contains('dark')
}

export const useThemeMode = () => {
  const [isDarkMode, setIsDarkMode] = useState(false)

  useEffect(() => {
    const updateThemeMode = () => {
      setIsDarkMode(isDarkModeEnabled())
    }

    updateThemeMode()

    const observer = new MutationObserver(updateThemeMode)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    })

    return () => observer.disconnect()
  }, [])

  return isDarkMode
}
