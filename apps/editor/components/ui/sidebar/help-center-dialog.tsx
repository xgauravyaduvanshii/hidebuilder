'use client'

import {
  CircleHelp,
  Github,
  Instagram,
  Linkedin,
  Loader2,
  Mail,
  Phone,
  Send,
  Twitter,
  User,
} from 'lucide-react'
import { useState } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/primitives/dialog'
import { BrandLogo } from './brand-logo'

type ContactFormState = {
  name: string
  email: string
  phone: string
  description: string
}

const INITIAL_FORM_STATE: ContactFormState = {
  name: '',
  email: '',
  phone: '',
  description: '',
}

const SOCIAL_LINKS = [
  {
    label: 'GitHub',
    href: 'https://github.com/xgauravyaduvanshii',
    icon: Github,
  },
  {
    label: 'LinkedIn',
    href: 'https://lindin.com/in/flyingdarkdev',
    icon: Linkedin,
  },
  {
    label: 'Instagram',
    href: 'https://instagram.com/gaurav_.096',
    icon: Instagram,
  },
  {
    label: 'X (Twitter)',
    href: 'https://x.com/darkdev064',
    icon: Twitter,
  },
]

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

export function HelpCenterDialog() {
  const [helpOpen, setHelpOpen] = useState(false)
  const [contactOpen, setContactOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [statusType, setStatusType] = useState<'success' | 'error' | null>(null)
  const [formState, setFormState] = useState<ContactFormState>(INITIAL_FORM_STATE)

  const onContactFormSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStatusMessage(null)
    setStatusType(null)

    const name = formState.name.trim()
    const email = formState.email.trim()
    const description = formState.description.trim()
    const phone = formState.phone.trim()

    if (!name || !email || !description) {
      setStatusType('error')
      setStatusMessage('Please fill in name, email, and description.')
      return
    }

    if (!isValidEmail(email)) {
      setStatusType('error')
      setStatusMessage('Please enter a valid email address.')
      return
    }

    setIsSubmitting(true)

    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name,
          email,
          phone: phone || null,
          description,
        }),
      })

      const payload = (await response.json().catch(() => null)) as { error?: string } | null

      if (!response.ok) {
        setStatusType('error')
        setStatusMessage(payload?.error ?? 'Failed to send your message. Please try again.')
        return
      }

      setStatusType('success')
      setStatusMessage('Message sent successfully. We will contact you soon.')
      setFormState(INITIAL_FORM_STATE)
    } catch {
      setStatusType('error')
      setStatusMessage('Network error. Please try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <>
      <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
        <DialogTrigger asChild>
          <button
            className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-all hover:bg-accent hover:text-accent-foreground"
            type="button"
          >
            <CircleHelp className="h-4 w-4" />
            <span className="sr-only">Help</span>
          </button>
        </DialogTrigger>
        <DialogContent className="overflow-hidden rounded-2xl border border-cyan-300/20 bg-[#070d1a] p-0 shadow-[0_24px_80px_rgba(2,6,23,0.8)] sm:max-w-[560px]">
          <div className="absolute inset-x-0 top-0 h-40 bg-[radial-gradient(circle_at_top,#155e75_0%,transparent_70%)]" />
          <div className="relative space-y-6 p-6">
            <DialogHeader className="space-y-3 text-center">
              <div className="mx-auto">
                <BrandLogo size="lg" />
              </div>
              <DialogTitle className="text-2xl text-zinc-100">FlyingDarkDev</DialogTitle>
              <DialogDescription className="text-zinc-400">
                Building tools that make design workflows faster, clearer, and production ready.
              </DialogDescription>
            </DialogHeader>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {SOCIAL_LINKS.map((link) => {
                const Icon = link.icon
                return (
                  <a
                    key={link.label}
                    className="flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-zinc-200 text-xs transition-colors hover:border-cyan-300/40 hover:bg-cyan-500/10"
                    href={link.href}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{link.label}</span>
                  </a>
                )
              })}
            </div>

            <div className="rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-center">
              <p className="font-medium text-zinc-100">flyingdarkdev.com</p>
              <p className="mt-1 text-xs text-zinc-400">(coming soon)</p>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#0b1222] px-4 py-3">
              <p className="text-sm text-zinc-300">
                FlyingDarkDev focuses on practical product engineering, creative frontend experiences,
                and scalable developer tools for modern web applications.
              </p>
            </div>

            <button
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 font-medium text-cyan-950 text-sm transition-colors hover:bg-cyan-400"
              onClick={() => {
                setHelpOpen(false)
                setContactOpen(true)
              }}
              type="button"
            >
              <Mail className="h-4 w-4" />
              Contact Now
            </button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={contactOpen}
        onOpenChange={(open) => {
          setContactOpen(open)
          if (!open) {
            setStatusMessage(null)
            setStatusType(null)
          }
        }}
      >
        <DialogContent className="rounded-2xl border border-cyan-300/20 bg-[#070d1a] p-6 sm:max-w-[560px]">
          <DialogHeader>
            <DialogTitle className="text-zinc-100">Contact FlyingDarkDev</DialogTitle>
            <DialogDescription className="text-zinc-400">
              Send your details and project notes. Message will be sent to the admin inbox.
            </DialogDescription>
          </DialogHeader>

          <form className="space-y-4" onSubmit={onContactFormSubmit}>
            <label className="space-y-1.5 text-sm">
              <span className="flex items-center gap-2 text-zinc-300">
                <User className="h-4 w-4" />
                Name
              </span>
              <input
                className="w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-zinc-100 outline-none transition-colors placeholder:text-zinc-500 focus:border-cyan-300/50"
                placeholder="Your name"
                required
                value={formState.name}
                onChange={(event) =>
                  setFormState((prev) => ({ ...prev, name: event.target.value }))
                }
              />
            </label>

            <label className="space-y-1.5 text-sm">
              <span className="flex items-center gap-2 text-zinc-300">
                <Mail className="h-4 w-4" />
                Email
              </span>
              <input
                className="w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-zinc-100 outline-none transition-colors placeholder:text-zinc-500 focus:border-cyan-300/50"
                placeholder="you@example.com"
                required
                type="email"
                value={formState.email}
                onChange={(event) =>
                  setFormState((prev) => ({ ...prev, email: event.target.value }))
                }
              />
            </label>

            <label className="space-y-1.5 text-sm">
              <span className="flex items-center gap-2 text-zinc-300">
                <Phone className="h-4 w-4" />
                Phone Number (Optional)
              </span>
              <input
                className="w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-zinc-100 outline-none transition-colors placeholder:text-zinc-500 focus:border-cyan-300/50"
                placeholder="+1 555 000 0000"
                value={formState.phone}
                onChange={(event) =>
                  setFormState((prev) => ({ ...prev, phone: event.target.value }))
                }
              />
            </label>

            <label className="space-y-1.5 text-sm">
              <span className="text-zinc-300">Description</span>
              <textarea
                className="min-h-28 w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-zinc-100 outline-none transition-colors placeholder:text-zinc-500 focus:border-cyan-300/50"
                placeholder="Tell us what you need..."
                required
                value={formState.description}
                onChange={(event) =>
                  setFormState((prev) => ({ ...prev, description: event.target.value }))
                }
              />
            </label>

            {statusMessage && (
              <div
                className={`rounded-lg border px-3 py-2 text-sm ${
                  statusType === 'success'
                    ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-200'
                    : 'border-rose-400/40 bg-rose-500/10 text-rose-200'
                }`}
              >
                {statusMessage}
              </div>
            )}

            <button
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 font-medium text-cyan-950 text-sm transition-colors hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-60"
              disabled={isSubmitting}
              type="submit"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Sending...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  Send
                </>
              )}
            </button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
