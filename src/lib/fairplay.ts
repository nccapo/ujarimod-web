// Fair Play shapes as the Gateway relays them (proto ujr.fairplay.v1,
// protojson names, 64-bit numbers as strings) and small pure helpers for the
// report form, "my reports" and the admin case pages.
//
// Release 2 proposals (launch-scope OPEN-F01/F03/F05): a report about a
// finished game within 24 hours of its end (a tournament complaint within 24
// hours of the tournament's end); a reporter only ever sees RECEIVED or
// REVIEWED, never the finding; an admin who is party to a case cannot
// decide or change it (RECUSED); a sanction can be lifted and restored.

export type MyReport = {
  report_id: string
  tournament_id?: string
  accused_id: string
  category: string
  status: string
  submitted_at?: string
  game_id?: string
  kind?: string
}

export type Decision = {
  decision_id: string
  finding: string
  rationale?: string
  decided_by?: string
  decided_at?: string
  revision?: number
}

export type Case = {
  case_id: string
  version: string
  kind: string
  status: string
  tournament_id?: string
  accused_id: string
  report_count?: number
  opened_at?: string
  decision?: Decision
  game_id?: string
}

export type Report = {
  report_id: string
  case_id: string
  tournament_id?: string
  reporter_id: string
  accused_id: string
  game_id?: string
  category: string
  description?: string
  submitted_at?: string
  kind?: string
}

export type Sanction = {
  sanction_id: string
  revision: string
  subject_id: string
  scope: string
  game_ids?: string[]
  starts_at?: string
  ends_at?: string
  status: string
  case_id?: string
  decision_id?: string
  reason_code?: string
  updated_at?: string
}

export type Action = {
  action_id: string
  kind: string
  tournament_id?: string
  player_id?: string
  status: string
  result_code?: string
  attempts?: number
  updated_at?: string
}

export type AuditEntry = { actor: string; action: string; occurred_at?: string; detail?: Record<string, string> }

export type CaseDetail = {
  case?: Case
  reports?: Report[]
  sanctions?: Sanction[]
  actions?: Action[]
  decisions?: Decision[]
  audit?: AuditEntry[]
}

/** MaxText is the server's bound on a description, rationale or reason. */
export const MaxText = 2000

export const categories = [
  { key: 'CHEATING', label: 'დახმარება (ძრავა, სხვა ადამიანი, ჩანაწერები)' },
  { key: 'COLLUSION', label: 'შეთანხმებული შედეგი' },
  { key: 'OTHER', label: 'სხვა დარღვევა' },
] as const

export type ReportCategory = (typeof categories)[number]['key']

/**
 * ReportTemplate is a ready-made report: the server's category and a
 * sentence the reporter can add details to. "Other" has no sentence, so the
 * reporter must write one.
 */
export type ReportTemplate = { key: string; category: ReportCategory; title: string; hint: string; text: string }

export const reportTemplates: readonly ReportTemplate[] = [
  {
    key: 'engine',
    category: 'CHEATING',
    title: 'ძრავის გამოყენება',
    hint: 'სვლები კომპიუტერის სიზუსტით',
    text: 'მეტოქის სვლები ზედმეტად ზუსტი იყო და ჭადრაკის პროგრამის (ძრავის) სვლებს ჰგავდა.',
  },
  {
    key: 'help',
    category: 'CHEATING',
    title: 'სხვისი დახმარება',
    hint: 'სხვა კარნახობდა ან მის ნაცვლად თამაშობდა',
    text: 'მგონია, რომ მეტოქეს პარტიის დროს სხვა ადამიანი ეხმარებოდა ან მის ნაცვლად თამაშობდა.',
  },
  {
    key: 'notes',
    category: 'CHEATING',
    title: 'წიგნები და ჩანაწერები',
    hint: 'სადებიუტო ბაზა, წიგნი, ჩანაწერები',
    text: 'მგონია, რომ მეტოქე პარტიის დროს წიგნებს, ჩანაწერებს ან სადებიუტო ბაზას იყენებდა.',
  },
  {
    key: 'collusion',
    category: 'COLLUSION',
    title: 'შეთანხმებული შედეგი',
    hint: 'შედეგი წინასწარ იყო შეთანხმებული',
    text: 'მგონია, რომ ამ პარტიის შედეგი წინასწარ იყო შეთანხმებული.',
  },
  {
    key: 'sandbagging',
    category: 'OTHER',
    title: 'განზრახ წაგება',
    hint: 'რეიტინგის ხელოვნურად დაწევა',
    text: 'მგონია, რომ მეტოქემ განზრახ წააგო, რეიტინგის ხელოვნურად დასაწევად.',
  },
  {
    key: 'stalling',
    category: 'OTHER',
    title: 'დროის გაწელვა',
    hint: 'წაგებულ პოზიციაში საათის ამოწურვა',
    text: 'მეტოქე წაგებულ პოზიციაში არ თამაშობდა და საათის ამოწურვას ელოდა.',
  },
  {
    key: 'name',
    category: 'OTHER',
    title: 'შეურაცხმყოფელი სახელი',
    hint: 'მომხმარებლის სახელი შეურაცხმყოფელია',
    text: 'მეტოქის მომხმარებლის სახელი შეურაცხმყოფელია.',
  },
  { key: 'other', category: 'OTHER', title: 'სხვა', hint: 'აღწერე საკუთარი სიტყვებით', text: '' },
]

/** reportText is the description sent for a template: its sentence, then the reporter's details. */
export function reportText(t: Pick<ReportTemplate, 'text'>, details: string): string {
  return [t.text, details.trim()].filter(Boolean).join('\n\n')
}

export const categoryLabels: Record<string, string> = {
  REPORT_CATEGORY_CHEATING: 'დახმარება',
  REPORT_CATEGORY_COLLUSION: 'შეთანხმებული შედეგი',
  REPORT_CATEGORY_OTHER: 'სხვა',
}

/** The reporter's view: received or reviewed, never the finding. */
export const reportStatusLabels: Record<string, string> = {
  REPORT_STATUS_RECEIVED: 'მიღებულია',
  REPORT_STATUS_REVIEWED: 'განხილულია',
}

export const caseKindLabels: Record<string, string> = {
  CASE_KIND_COMPLAINT: 'საჩივარი ტურნირზე',
  CASE_KIND_LIVE: 'მოხსნა ტურნირის დროს',
  CASE_KIND_FRIENDLY: 'საჩივარი ამხანაგურ პარტიაზე',
}

export const caseStatusLabels: Record<string, string> = {
  CASE_STATUS_OPEN: 'ღია',
  CASE_STATUS_DECIDED: 'გადაწყვეტილი',
}

export const findings = [
  { key: 'NO_VIOLATION_FOUND', label: 'დარღვევა არ დადასტურდა' },
  { key: 'INSUFFICIENT_EVIDENCE', label: 'მტკიცებულება არასაკმარისია' },
  { key: 'VIOLATION_CONFIRMED', label: 'დარღვევა დადასტურდა' },
] as const

export const findingLabels: Record<string, string> = Object.fromEntries(findings.map((f) => [`FINDING_${f.key}`, f.label]))

export const scopeLabels: Record<string, string> = {
  SANCTION_SCOPE_TOURNAMENT_REGISTRATION: 'ტურნირებზე რეგისტრაციის აკრძალვა',
  SANCTION_SCOPE_GAME_MOVES: 'სვლების დაბლოკვა მიმდინარე პარტიებში',
}

export const sanctionStatusLabels: Record<string, string> = {
  SANCTION_STATUS_ACTIVE: 'მოქმედებს',
  SANCTION_STATUS_REVOKED: 'მოხსნილია',
}

export const actionStatusLabels: Record<string, string> = {
  ACTION_STATUS_PENDING: 'მიმდინარეობს',
  ACTION_STATUS_APPLIED: 'შესრულდა',
  ACTION_STATUS_REJECTED: 'უარყოფილია',
}

const failures: Record<string, string> = {
  ERROR_CODE_REPORTING_CLOSED:
    'საჩივრის ვადა დახურულია ან ჯერ არ გახსნილა: ტურნირზე — მისი დასრულებიდან 24 საათის განმავლობაში, ამხანაგურ პარტიაზე — პარტიის დასრულებიდან 24 საათის განმავლობაში.',
  ERROR_CODE_NOT_A_PARTICIPANT: 'საჩივრის შეტანა მხოლოდ იმ მოთამაშეზე შეიძლება, ვისთანაც ერთად ითამაშე.',
  ERROR_CODE_DUPLICATE_REPORT: 'ამ მოთამაშეზე აქ საჩივარი უკვე შეიტანე.',
  ERROR_CODE_INVALID_ARGUMENT: 'მონაცემები არასწორია — შეამოწმე კატეგორია და აღწერა (1–2000 სიმბოლო).',
  ERROR_CODE_RECUSED: 'ამ საქმეში მონაწილე ხარ (ბრალდებული, მომჩივანი ან სანქცირებული) — გადაწყვეტილებას სხვა ადმინისტრატორი მიიღებს.',
  ERROR_CODE_VERSION_CONFLICT: 'საქმე ამასობაში შეიცვალა — ნაჩვენებია ახალი მდგომარეობა, შეამოწმე და სცადე თავიდან.',
  ERROR_CODE_INVALID_STATE: 'საქმის ან სანქციის ახლანდელ მდგომარეობაში ეს ვერ მოხერხდება.',
  ERROR_CODE_NOT_FOUND: 'ვერ მოიძებნა.',
  ERROR_CODE_FORBIDDEN: 'ამის უფლება არ გაქვს.',
  FORBIDDEN: 'ამის უფლება არ გაქვს.',
  ERROR_CODE_DEPENDENCY_UNAVAILABLE: 'Fair Play დროებით მიუწვდომელია, სცადე მოგვიანებით.',
  DEPENDENCY_UNAVAILABLE: 'Fair Play დროებით მიუწვდომელია, სცადე მოგვიანებით.',
  ERROR_CODE_OVERLOADED: 'სერვერი გადატვირთულია, სცადე მოგვიანებით.',
  OVERLOADED: 'სერვერი გადატვირთულია, სცადე მოგვიანებით.',
  ERROR_CODE_COMMAND_EXPIRED: 'მოთხოვნას ვადა გაუვიდა — სცადე თავიდან.',
}

/** failure is the Georgian message of a Fair Play error code. */
export function failure(code: string): string {
  return failures[code] ?? `შეცდომა: ${code}`
}

/** textError checks a description, rationale or reason the way the server does. */
export function textError(s: string, what = 'ტექსტი'): string {
  const n = [...s.trim()].length
  if (n === 0) return `${what} სავალდებულოა.`
  if (n > MaxText) return `${what} ${MaxText} სიმბოლოზე გრძელია (${n}).`
  return ''
}

export const ReportWindowMs = 24 * 60 * 60 * 1000

/** reportable says whether a game finished at finishedAt can still be reported at now. */
export function reportable(finishedAt: string | undefined, now = Date.now()): boolean {
  if (!finishedAt) return false
  const t = Date.parse(finishedAt)
  return !Number.isNaN(t) && now - t >= 0 && now - t < ReportWindowMs
}

type GameRow = { game_id: string; opponent?: { player_id?: string }; finished_at?: string }

/** gamesAgainst keeps my finished games against playerId that can still be reported. */
export function gamesAgainst<T extends GameRow>(games: T[], playerId: string, now = Date.now()): T[] {
  return games.filter((g) => g.opponent?.player_id === playerId && reportable(g.finished_at, now))
}

/** isAdmin reads the admin role from /v1/me. */
export function isAdmin(me: { roles?: string[] } | null | undefined): boolean {
  return !!me?.roles?.includes('admin')
}

/** sanctionActions says which buttons a sanction offers; the server still decides. */
export function sanctionActions(s: Pick<Sanction, 'status' | 'ends_at'>, now = Date.now()) {
  const future = !!s.ends_at && Date.parse(s.ends_at) > now
  return {
    revoke: s.status === 'SANCTION_STATUS_ACTIVE' && future,
    restore: s.status === 'SANCTION_STATUS_REVOKED' && future,
  }
}

export const auditLabels: Record<string, string> = {
  'case.decide': 'გადაწყვეტილება',
  'case.revise': 'გადაწყვეტილების ახალი რედაქცია',
  'sanction.revoke': 'სანქციის მოხსნა',
  'sanction.restore': 'სანქციის აღდგენა',
}
