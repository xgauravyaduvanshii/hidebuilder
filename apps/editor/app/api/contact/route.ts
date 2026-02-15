import { type NextRequest, NextResponse } from 'next/server'
import { Resend } from 'resend'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const ADMIN_EMAIL = 'flyingdarkdev@gmail.com'
const CONTACT_FROM = process.env.CONTACT_FROM_EMAIL || 'HideBuilder <noreply@hidebuilder.app>'

function sanitize(input: unknown): string {
  if (typeof input !== 'string') return ''
  return input.trim()
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      name?: unknown
      email?: unknown
      phone?: unknown
      description?: unknown
    }

    const name = sanitize(body.name)
    const email = sanitize(body.email)
    const phone = sanitize(body.phone)
    const description = sanitize(body.description)

    if (!name || !email || !description) {
      return NextResponse.json(
        { error: 'Name, email, and description are required.' },
        { status: 400 },
      )
    }

    if (!isValidEmail(email)) {
      return NextResponse.json({ error: 'Please provide a valid email address.' }, { status: 400 })
    }

    const apiKey = process.env.RESEND_API_KEY
    if (!apiKey || apiKey.trim() === '') {
      return NextResponse.json(
        { error: 'Email service is not configured yet (missing RESEND_API_KEY).' },
        { status: 500 },
      )
    }

    const resend = new Resend(apiKey)

    const safeName = escapeHtml(name)
    const safeEmail = escapeHtml(email)
    const safePhone = phone ? escapeHtml(phone) : 'Not provided'
    const safeDescription = escapeHtml(description).replaceAll('\n', '<br />')

    await resend.emails.send({
      from: CONTACT_FROM,
      to: ADMIN_EMAIL,
      replyTo: email,
      subject: `[HideBuilder] New contact request from ${name}`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto; line-height: 1.6; color: #111827;">
          <h2 style="margin-bottom: 8px;">New Contact Request</h2>
          <p style="margin-top: 0; color: #6b7280;">Submitted from HideBuilder help panel.</p>
          <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 16px 0;" />
          <p><strong>Name:</strong> ${safeName}</p>
          <p><strong>Email:</strong> ${safeEmail}</p>
          <p><strong>Phone:</strong> ${safePhone}</p>
          <p><strong>Description:</strong></p>
          <div style="background: #f9fafb; border: 1px solid #e5e7eb; padding: 12px; border-radius: 8px;">
            ${safeDescription}
          </div>
        </div>
      `,
      text: [
        'New Contact Request (HideBuilder)',
        `Name: ${name}`,
        `Email: ${email}`,
        `Phone: ${phone || 'Not provided'}`,
        '',
        'Description:',
        description,
      ].join('\n'),
    })

    return NextResponse.json({ ok: true })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    return NextResponse.json({ error: `Failed to send message: ${message}` }, { status: 500 })
  }
}
