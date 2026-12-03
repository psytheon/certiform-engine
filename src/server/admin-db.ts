import {
  DbError,
  getSupabaseClient,
  type CertificateRow,
  type EmailStatus,
} from "./db";

export type WindowMode = "auto" | "open" | "closed";

export interface EventStats {
  submissions: number;
  certificates: number;
  emailSent: number;
  emailFailed: number;
  emailPending: number;
  members: number;
  lastSubmissionAt: string | null;
}

export interface AdminSubmissionRow {
  id: string;
  created_at: string;
  full_name: string;
  email: string;
  answers: Record<string, unknown>;
  code: string | null;
  email_status: EmailStatus | null;
}

export interface MemberRow {
  email: string;
  full_name: string;
  student_no: string | null;
  phone: string | null;
  units: string[];
  department: string | null;
  year: string | null;
  consent_at: string;
  source_event: string | null;
  created_at: string;
  updated_at: string;
}

export interface SubmissionRow {
  id: string;
  event_slug: string;
  email: string;
  full_name: string;
  answers: Record<string, unknown>;
  ip_hash: string | null;
  user_agent: string | null;
  created_at: string;
}

export interface CertificateWithSubmission {
  certificate: CertificateRow;
  submission: SubmissionRow;
}

export interface EventOverrideRow {
  slug: string;
  window_mode: WindowMode;
  disable_qr: boolean;
  disable_verbal_code: boolean;
  disable_turnstile: boolean;
  closes_at: string | null;
  note: string | null;
  updated_at: string;
}

export interface EventOverridePatch {
  window_mode?: WindowMode;
  disable_qr?: boolean;
  disable_verbal_code?: boolean;
  disable_turnstile?: boolean;
  closes_at?: string | null;
  note?: string | null;
}

const PAGE_SIZE = 1000;

const OVERRIDE_COLUMNS =
  "slug, window_mode, disable_qr, disable_verbal_code, disable_turnstile, closes_at, note, updated_at";

function toDbError(
  context: string,
  error: { message: string; code?: string; details?: string | null }
): DbError {
  return new DbError(
    `${context}: ${error.message}`,
    error.code,
    error.details ?? undefined
  );
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

interface RawJoinedSubmissionRow {
  id: string;
  created_at: string;
  full_name: string;
  email: string;
  answers: unknown;
  certificates:
    | { code: string; email_status: EmailStatus }
    | Array<{ code: string; email_status: EmailStatus }>
    | null;
}

/**
 * Aggregates live submission, certificate, email, and membership counts for an event.
 */
export async function getStats(slug: string): Promise<EventStats> {
  const client = getSupabaseClient();

  const [
    subCountRes,
    lastSubRes,
    certCountRes,
    sentCountRes,
    failedCountRes,
    pendingCountRes,
    membersCountRes,
  ] = await Promise.all([
    client
      .from("submissions")
      .select("id", { count: "exact", head: true })
      .eq("event_slug", slug),
    client
      .from("submissions")
      .select("created_at")
      .eq("event_slug", slug)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle<{ created_at: string }>(),
    client
      .from("certificates")
      .select("code", { count: "exact", head: true })
      .eq("event_slug", slug),
    client
      .from("certificates")
      .select("code", { count: "exact", head: true })
      .eq("event_slug", slug)
      .eq("email_status", "sent"),
    client
      .from("certificates")
      .select("code", { count: "exact", head: true })
      .eq("event_slug", slug)
      .eq("email_status", "failed"),
    client
      .from("certificates")
      .select("code", { count: "exact", head: true })
      .eq("event_slug", slug)
      .eq("email_status", "pending"),
    client
      .from("members")
      .select("email", { count: "exact", head: true })
      .eq("source_event", slug),
  ]);

  if (subCountRes.error) {
    throw toDbError("getStats (submissions count) failed", subCountRes.error);
  }
  if (lastSubRes.error) {
    throw toDbError("getStats (last submission) failed", lastSubRes.error);
  }
  if (certCountRes.error) {
    throw toDbError("getStats (certificates count) failed", certCountRes.error);
  }
  if (sentCountRes.error) {
    throw toDbError("getStats (email sent count) failed", sentCountRes.error);
  }
  if (failedCountRes.error) {
    throw toDbError(
      "getStats (email failed count) failed",
      failedCountRes.error
    );
  }
  if (pendingCountRes.error) {
    throw toDbError(
      "getStats (email pending count) failed",
      pendingCountRes.error
    );
  }
  if (membersCountRes.error) {
    throw toDbError("getStats (members count) failed", membersCountRes.error);
  }

  return {
    submissions: subCountRes.count ?? 0,
    certificates: certCountRes.count ?? 0,
    emailSent: sentCountRes.count ?? 0,
    emailFailed: failedCountRes.count ?? 0,
    emailPending: pendingCountRes.count ?? 0,
    members: membersCountRes.count ?? 0,
    lastSubmissionAt: lastSubRes.data?.created_at ?? null,
  };
}

/**
 * Lists all submissions for an event joined with their certificate code and email status.
 */
export async function listSubmissions(
  slug: string
): Promise<AdminSubmissionRow[]> {
  const client = getSupabaseClient();
  const rows: AdminSubmissionRow[] = [];

  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await client
      .from("submissions")
      .select(
        "id, created_at, full_name, email, answers, certificates(code, email_status)"
      )
      .eq("event_slug", slug)
      .order("created_at", { ascending: true })
      .range(from, from + PAGE_SIZE - 1)
      .returns<RawJoinedSubmissionRow[]>();

    if (error) {
      throw toDbError("listSubmissions failed", error);
    }

    const batch = data ?? [];
    for (const row of batch) {
      const joined = row.certificates;
      const cert = Array.isArray(joined) ? (joined[0] ?? null) : joined;
      rows.push({
        id: row.id,
        created_at: row.created_at,
        full_name: row.full_name,
        email: row.email,
        answers: asRecord(row.answers),
        code: cert?.code ?? null,
        email_status: cert?.email_status ?? null,
      });
    }

    if (batch.length < PAGE_SIZE) {
      break;
    }
  }

  return rows;
}

/**
 * Lists club members, optionally filtered by `source_event`.
 */
export async function listMembers(slug?: string): Promise<MemberRow[]> {
  const client = getSupabaseClient();
  const rows: MemberRow[] = [];

  for (let from = 0; ; from += PAGE_SIZE) {
    let query = client
      .from("members")
      .select(
        "email, full_name, student_no, phone, units, department, year, consent_at, source_event, created_at, updated_at"
      );

    if (slug) {
      query = query.eq("source_event", slug);
    }

    const { data, error } = await query
      .order("consent_at", { ascending: true })
      .range(from, from + PAGE_SIZE - 1)
      .returns<MemberRow[]>();

    if (error) {
      throw toDbError("listMembers failed", error);
    }

    const batch = data ?? [];
    for (const row of batch) {
      rows.push({
        ...row,
        units: Array.isArray(row.units) ? row.units : [],
      });
    }

    if (batch.length < PAGE_SIZE) {
      break;
    }
  }

  return rows;
}

/**
 * Looks up a certificate and its parent submission by verification code.
 */
export async function findByCode(
  code: string
): Promise<CertificateWithSubmission | null> {
  const normalized = code.trim().toUpperCase();
  if (!normalized) {
    return null;
  }

  const client = getSupabaseClient();
  const { data: certificate, error: certError } = await client
    .from("certificates")
    .select(
      "code, submission_id, event_slug, full_name, issued_at, email_status, email_error, email_sent_at"
    )
    .eq("code", normalized)
    .maybeSingle<CertificateRow>();

  if (certError) {
    throw toDbError("findByCode (certificate) failed", certError);
  }
  if (!certificate) {
    return null;
  }

  const { data: submission, error: subError } = await client
    .from("submissions")
    .select(
      "id, event_slug, email, full_name, answers, ip_hash, user_agent, created_at"
    )
    .eq("id", certificate.submission_id)
    .maybeSingle<SubmissionRow>();

  if (subError) {
    throw toDbError("findByCode (submission) failed", subError);
  }
  if (!submission) {
    return null;
  }

  return {
    certificate,
    submission: {
      ...submission,
      answers: asRecord(submission.answers),
    },
  };
}

/**
 * Updates participant full name across certificates.full_name, submissions.full_name,
 * and submissions.answers.fullName. Returns null if the code is not found.
 */
export async function updateName(
  code: string,
  newName: string
): Promise<CertificateWithSubmission | null> {
  const trimmedName = newName.trim();
  if (!trimmedName) {
    throw new Error("Yeni ad soyad boş olamaz.");
  }

  const found = await findByCode(code);
  if (!found) {
    return null;
  }

  const client = getSupabaseClient();
  const updatedAnswers: Record<string, unknown> = {
    ...found.submission.answers,
    fullName: trimmedName,
  };

  const { error: certError } = await client
    .from("certificates")
    .update({ full_name: trimmedName })
    .eq("code", found.certificate.code);

  if (certError) {
    throw toDbError("updateName (certificate) failed", certError);
  }

  const { error: subError } = await client
    .from("submissions")
    .update({ full_name: trimmedName, answers: updatedAnswers })
    .eq("id", found.submission.id);

  if (subError) {
    throw toDbError("updateName (submission) failed", subError);
  }

  return {
    certificate: {
      ...found.certificate,
      full_name: trimmedName,
    },
    submission: {
      ...found.submission,
      full_name: trimmedName,
      answers: updatedAnswers,
    },
  };
}

/**
 * Deletes the submission associated with a certificate code (cascade-deletes the certificate).
 * Returns true if deleted, false if the certificate code was not found.
 */
export async function deleteSubmissionByCode(code: string): Promise<boolean> {
  const found = await findByCode(code);
  if (!found) {
    return false;
  }

  const client = getSupabaseClient();
  const { error } = await client
    .from("submissions")
    .delete()
    .eq("id", found.submission.id);

  if (error) {
    throw toDbError("deleteSubmissionByCode failed", error);
  }

  return true;
}

/**
 * Reads the live override row for an event from public.event_overrides, or null if defaults apply.
 */
export async function getOverride(
  slug: string
): Promise<EventOverrideRow | null> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("event_overrides")
    .select(OVERRIDE_COLUMNS)
    .eq("slug", slug)
    .maybeSingle<EventOverrideRow>();

  if (error) {
    throw toDbError("getOverride failed", error);
  }

  return data;
}

/**
 * Merges a partial patch onto any existing override row (or defaults) and upserts it.
 */
export async function upsertOverride(
  slug: string,
  patch: EventOverridePatch
): Promise<EventOverrideRow> {
  const existing = await getOverride(slug);
  const client = getSupabaseClient();

  const payload = {
    slug,
    window_mode: patch.window_mode ?? existing?.window_mode ?? "auto",
    disable_qr: patch.disable_qr ?? existing?.disable_qr ?? false,
    disable_verbal_code:
      patch.disable_verbal_code ?? existing?.disable_verbal_code ?? false,
    disable_turnstile:
      patch.disable_turnstile ?? existing?.disable_turnstile ?? false,
    closes_at:
      patch.closes_at !== undefined ? patch.closes_at : (existing?.closes_at ?? null),
    note: patch.note !== undefined ? patch.note : (existing?.note ?? null),
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await client
    .from("event_overrides")
    .upsert(payload, { onConflict: "slug" })
    .select(OVERRIDE_COLUMNS)
    .single<EventOverrideRow>();

  if (error) {
    throw toDbError("upsertOverride failed", error);
  }

  return data;
}

/**
 * Deletes an event's override row so all defaults apply again.
 */
export async function deleteOverride(slug: string): Promise<void> {
  const client = getSupabaseClient();
  const { error } = await client
    .from("event_overrides")
    .delete()
    .eq("slug", slug);

  if (error) {
    throw toDbError("deleteOverride failed", error);
  }
}
