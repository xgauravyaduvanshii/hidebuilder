import type { Metadata } from 'next'
import localFont from 'next/font/local'
import Script from 'next/script'
import './globals.css'

const geistSans = localFont({
  src: './fonts/GeistVF.woff',
  variable: '--font-geist-sans',
})
const geistMono = localFont({
  src: './fonts/GeistMonoVF.woff',
  variable: '--font-geist-mono',
})

export const metadata: Metadata = {
  title: 'HideBuilder',
  description: 'HideBuilder by FlyingDarkDev - a modern 3D building editor.',
}

const THEME_STORAGE_KEY = 'editor-theme'
const LIGHT_VIEWER_BACKGROUND = '#fafafa'
const DARK_VIEWER_BACKGROUND = '#101318'
const THEME_INIT_SCRIPT = `
(() => {
  try {
    const storedTheme = window.localStorage.getItem('${THEME_STORAGE_KEY}')
    const isDark = storedTheme === 'dark'
    document.documentElement.classList.toggle('dark', isDark)
    document.documentElement.style.colorScheme = isDark ? 'dark' : 'light'
    document.documentElement.style.setProperty(
      '--viewer-background',
      isDark ? '${DARK_VIEWER_BACKGROUND}' : '${LIGHT_VIEWER_BACKGROUND}',
    )
  } catch {}
})()
`

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${geistSans.variable} ${geistMono.variable}`}>
        <Script id="theme-init" strategy="beforeInteractive">
          {THEME_INIT_SCRIPT}
        </Script>
        {children}
      </body>
    </html>
  )
}
