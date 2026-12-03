import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getEnv } from "./env";

export type EmailStatus = "pending" | "sent" | "failed" | "skipped";

export interface SubmissionSummary {
  id: string;
  full_name: string;
  created_at: string;
}

export interface InsertSubmissionInput {
  slug: string;
  email: string;
  fullName: string;
  answers: Record<string, unknown>;
  ipHash?: string | null;
  userAgent?: string | null;
}

export type InsertSubmissionResult = { id: string } | { conflict: true };

export interface InsertCertificateInput {
  code: string;
  submissionId: string;
  slug: string;
  fullName: string;
}

export interface CertificateRow {
  code: string;
  submission_id: string;
  event_slug: string;
  full_name: string;
  issued_at: string;
  email_status: EmailStatus;
  email_error: string | null;
  email_sent_at: string | null;
}

export interface UpsertMemberInput {
  email: string;
  fullName: string;
  studentNo?: string | null;
  phone?: string | null;
  units?: string[];
  department?: string | null;
  year?: string | null;
  consentAt: string | Date;
  sourceEvent?: string | null;
  /**
   * When false, an email that is already a member is left untouched (used by the
   * demo event so rehearsals never overwrite real members). Default true.
   */
  updateExisting?: boolean;
}

export interface FailedEmailRecord {
  code: string;
  submission_id: string;
  event_slug: string;
  full_name: string;
  email: string | null;
  issued_at: string;
  email_status: EmailStatus;
  email_error: string | null;
}

export class DbError extends Error {
  readonly code?: string;
  readonly details?: string;

  constructor(message: string, code?: string, details?: string) {
    super(message);
    this.name = "DbError";
    this.code = code;
    this.details = details;
  }
}

const PG_UNIQUE_VIOLATION = "23505";

let supabaseClient: SupabaseClient | null = null;

/**
 * Returns the lazily created singleton Supabase service-role client.
 */
export function getSupabaseClient(): SupabaseClient {
  if (!supabaseClient) {
    const env = getEnv();
    supabaseClient = createClient(
      env.SUPABASE_URL,
      env.SUPABASE_SERVICE_ROLE_KEY,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );
  }
  return supabaseClient;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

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

/**
 * Finds an existing submission for an (event_slug, email) pair.
 */
export async function findSubmission(
  slug: string,
  email: string
): Promise<SubmissionSummary | null> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("submissions")
    .select("id, full_name, created_at")
    .eq("event_slug", slug)
    .eq("email", normalizeEmail(email))
    .maybeSingle<SubmissionSummary>();

  if (error) {
    throw toDbError("findSubmission failed", error);
  }

  return data;
}

/**
 * Inserts a new submission. Returns `{ conflict: true }` on unique violation (23505).
 */
export async function insertSubmission(
  input: InsertSubmissionInput
): Promise<InsertSubmissionResult> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("submissions")
    .insert({
      event_slug: input.slug,
      email: normalizeEmail(input.email),
      full_name: input.fullName.trim(),
      answers: input.answers,
      ip_hash: input.ipHash ?? null,
      user_agent: input.userAgent ?? null,
    })
    .select("id")
    .single<{ id: string }>();

  if (error) {
    if (error.code === PG_UNIQUE_VIOLATION) {
      return { conflict: true };
    }
    throw toDbError("insertSubmission failed", error);
  }

  return { id: data.id };
}

/**
 * Inserts a new certificate row linked to a submission.
 */
export async function insertCertificate(
  input: InsertCertificateInput
): Promise<CertificateRow> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("certificates")
    .insert({
      code: input.code,
      submission_id: input.submissionId,
      event_slug: input.slug,
      full_name: input.fullName.trim(),
    })
    .select(
      "code, submission_id, event_slug, full_name, issued_at, email_status, email_error, email_sent_at"
    )
    .single<CertificateRow>();

  if (error) {
    throw toDbError("insertCertificate failed", error);
  }

  return data;
}

/**
 * Retrieves a certificate by its 10-character verification code.
 */
export async function getCertificateByCode(
  code: string
): Promise<CertificateRow | null> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("certificates")
    .select(
      "code, submission_id, event_slug, full_name, issued_at, email_status, email_error, email_sent_at"
    )
    .eq("code", code.trim().toUpperCase())
    .maybeSingle<CertificateRow>();

  if (error) {
    throw toDbError("getCertificateByCode failed", error);
  }

  return data;
}

/**
 * Retrieves a certificate by its parent submission UUID.
 */
export async function getCertificateBySubmission(
  submissionId: string
): Promise<CertificateRow | null> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("certificates")
    .select(
      "code, submission_id, event_slug, full_name, issued_at, email_status, email_error, email_sent_at"
    )
    .eq("submission_id", submissionId)
    .maybeSingle<CertificateRow>();

  if (error) {
    throw toDbError("getCertificateBySubmission failed", error);
  }

  return data;
}

/**
 * Updates the email delivery status (and optional error / sent timestamp) for a certificate.
 */
export async function setEmailStatus(
  code: string,
  status: EmailStatus,
  errorMessage?: string | null
): Promise<void> {
  const client = getSupabaseClient();
  const updatePayload: {
    email_status: EmailStatus;
    email_error: string | null;
    email_sent_at?: string;
  } = {
    email_status: status,
    email_error: errorMessage ?? null,
  };

  if (status === "sent") {
    updatePayload.email_sent_at = new Date().toISOString();
    updatePayload.email_error = null;
  }

  const { error } = await client
    .from("certificates")
    .update(updatePayload)
    .eq("code", code);

  if (error) {
    throw toDbError("setEmailStatus failed", error);
  }
}

/**
 * Creates or updates a club membership record keyed by email.
 *
 * `source_event` (and `created_at`) belong to the event where the person first
 * joined and are never overwritten, so each event's member list stays stable and
 * a later event (or the demo) cannot move a member out of it.
 */
export async function upsertMember(input: UpsertMemberInput): Promise<void> {
  const client = getSupabaseClient();
  const email = normalizeEmail(input.email);
  const consentIso =
    input.consentAt instanceof Date
      ? input.consentAt.toISOString()
      : input.consentAt;

  const details = {
    full_name: input.fullName.trim(),
    student_no: input.studentNo ?? null,
    phone: input.phone ?? null,
    units: input.units ?? [],
    department: input.department ?? null,
    year: input.year ?? null,
    consent_at: consentIso,
    updated_at: new Date().toISOString(),
  };

  // Insert only if new: ON CONFLICT DO NOTHING returns no row for an existing email.
  const { data: inserted, error } = await client
    .from("members")
    .upsert(
      { email, ...details, source_event: input.sourceEvent ?? null },
      { onConflict: "email", ignoreDuplicates: true }
    )
    .select("email");

  if (error) {
    throw toDbError("upsertMember failed", error);
  }
  if ((inserted?.length ?? 0) > 0 || input.updateExisting === false) {
    return;
  }

  const { error: updateError } = await client
    .from("members")
    .update(details)
    .eq("email", email);

  if (updateError) {
    throw toDbError("upsertMember update failed", updateError);
  }
}

interface RawFailedEmailRow {
  code: string;
  submission_id: string;
  event_slug: string;
  full_name: string;
  issued_at: string;
  email_status: EmailStatus;
  email_error: string | null;
  submissions: { email: string } | { email: string }[] | null;
}

/**
 * Lists certificates whose email delivery failed, optionally filtered by event slug.
 */
export async function listFailedEmails(
  slug?: string
): Promise<FailedEmailRecord[]> {
  const client = getSupabaseClient();
  let query = client
    .from("certificates")
    .select(
      "code, submission_id, event_slug, full_name, issued_at, email_status, email_error, submissions(email)"
    )
    .eq("email_status", "failed")
    .order("issued_at", { ascending: false });

  if (slug) {
    query = query.eq("event_slug", slug);
  }

  const { data, error } = await query.returns<RawFailedEmailRow[]>();

  if (error) {
    throw toDbError("listFailedEmails failed", error);
  }

  return (data ?? []).map((row) => {
    const joined = row.submissions;
    const email = Array.isArray(joined)
      ? (joined[0]?.email ?? null)
      : (joined?.email ?? null);

    return {
      code: row.code,
      submission_id: row.submission_id,
      event_slug: row.event_slug,
      full_name: row.full_name,
      email,
      issued_at: row.issued_at,
      email_status: row.email_status,
      email_error: row.email_error,
    };
  });
}
