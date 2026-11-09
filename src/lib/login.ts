import type { LoginStep } from './identity'

// Routing of the passwordless login steps. Tickets travel in router state
// (or, after Google, in the URL fragment, which never reaches a server)
// and are wiped from the address bar once read.

export type Next =
  | { kind: 'done' }
  | { kind: 'signup'; ticket: string; email: string; inviteRequired: boolean }
  | { kind: 'totp'; ticket: string }
  | { kind: 'totp_setup'; ticket: string }

/** next says where a login step leads. */
export function next(step: LoginStep): Next {
  switch (step.status) {
    case 'signed_in':
      return { kind: 'done' }
    case 'signup_required':
      return { kind: 'signup', ticket: step.ticket, email: step.email, inviteRequired: step.invite_required }
    case 'totp_required':
      return { kind: 'totp', ticket: step.ticket }
    case 'totp_setup_required':
      return { kind: 'totp_setup', ticket: step.ticket }
  }
}

/** fragment reads key=value pairs from a URL fragment (#a=1&b=2). */
export function fragment(hash: string): Record<string, string> {
  return Object.fromEntries(new URLSearchParams(hash.replace(/^#/, '')))
}

/** normalizeCode keeps the digits of a typed or pasted code. */
export function normalizeCode(s: string): string {
  return s.replace(/\D/g, '').slice(0, 6)
}

/** groupKey splits a TOTP key into groups of four for typing it by hand. */
export function groupKey(secret: string): string {
  return secret.match(/.{1,4}/g)?.join(' ') ?? ''
}

const messages: Record<string, string> = {
  invalid_code: 'კოდი არასწორია ან ვადა გაუვიდა. მოითხოვე ახალი.',
  invalid_ticket: 'შესვლის ვადა გავიდა. დაიწყე თავიდან.',
  invalid_field: 'შეამოწმე შეყვანილი მონაცემები.',
  rate_limited: 'ძალიან ბევრი მოთხოვნა. სცადე ცოტა ხანში.',
  account_restricted: 'ანგარიში შეჩერებულია. დაგვიკავშირდი, თუ ფიქრობ, რომ ეს შეცდომაა.',
  totp_enrollment_required: 'ადმინისტრატორის ანგარიშს სჭირდება ორეტაპიანი დაცვა (TOTP). მიმართე ოპერატორს.',
  invite_required: 'დახურულ ბეტაზე შესასვლელად საჭიროა მოწვევის კოდი.',
  invalid_invite: 'მოწვევის კოდი არასწორია ან უკვე გამოყენებულია.',
  handle_taken: 'ეს სახელი უკვე დაკავებულია.',
  account_exists: 'ამ ელფოსტით ანგარიში უკვე შეიქმნა. შედი თავიდან.',
  google_disabled: 'Google-ით შესვლა ჯერ არ არის ჩართული.',
  google_failed: 'Google-ით შესვლა ვერ მოხერხდა. სცადე თავიდან.',
  google_cancelled: 'Google-ით შესვლა გაუქმდა.',
  google_email_unverified: 'Google-ის ანგარიშის ელფოსტა დადასტურებული არ არის.',
  google_conflict: 'ამ ელფოსტის ანგარიში უკვე სხვა Google-ის ანგარიშს უკავშირდება.',
  invalid_or_expired: 'ბმული არასწორია ან ვადა გაუვიდა.',
  unavailable: 'სერვისი დროებით მიუწვდომელია. სცადე ცოტა ხანში.',
}

/** message is the Georgian text of an Identity error code. */
export function message(code: string): string {
  return messages[code] ?? `შეცდომა: ${code}`
}
