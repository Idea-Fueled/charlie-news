/**
 * Parses automation run logs into separated categories:
 * - Geographical filtering logs (skipped/rejected non-Australian or unclear stories)
 * - Warnings (e.g. single RSS source feed failure or missing photo notice)
 * - Actual errors (Claude API failure, validation failure, DB save error, fatal errors)
 *
 * Maintains full backwards compatibility with historical automation_runs records
 * where geographical filtering logs were stored inside the `errors` field.
 */

export interface ParsedAutomationRunLogs {
  filteredCount: number
  filteringLogs: string[]
  warnings: string[]
  errors: string[]
}

const LOG_ENTRY_SPLIT_REGEX =
  /\r?\n|(?=\[(?:Geo Filter|Claude Geo Reject|Post-Gen Geo Check|Photo Notice)\]|RSS source (?:failure|exception):|Claude generation failed|Validation failed|Database save error|Unhandled automation failure)/g

const GEO_LOG_PREFIX_REGEX = /^\[(?:Geo Filter|Claude Geo Reject|Post-Gen Geo Check)\]/
const WARNING_PREFIX_REGEX = /^(?:RSS source (?:failure|exception):|\[Photo Notice\])/

export function parseAutomationRunLogs(run: {
  storiesFiltered?: number | null
  filteringLogs?: string | null
  errors?: string | null
}): ParsedAutomationRunLogs {
  const filteringLogs: string[] = []
  const warnings: string[] = []
  const errors: string[] = []

  // 1. Read dedicated filteringLogs field if present (new runs)
  if (run.filteringLogs && typeof run.filteringLogs === 'string') {
    const lines = run.filteringLogs
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
    filteringLogs.push(...lines)
  }

  // 2. Parse errors field (separating any legacy [Geo Filter] lines from actual warnings/errors)
  if (run.errors && typeof run.errors === 'string') {
    const entries = run.errors
      .split(LOG_ENTRY_SPLIT_REGEX)
      .map((l) => l.trim())
      .filter(Boolean)

    for (const entry of entries) {
      if (GEO_LOG_PREFIX_REGEX.test(entry)) {
        filteringLogs.push(entry)
      } else if (WARNING_PREFIX_REGEX.test(entry)) {
        warnings.push(entry)
      } else {
        errors.push(entry)
      }
    }
  }

  const filteredCount =
    typeof run.storiesFiltered === 'number' && run.storiesFiltered > 0
      ? Math.max(run.storiesFiltered, filteringLogs.length)
      : filteringLogs.length

  return {
    filteredCount,
    filteringLogs,
    warnings,
    errors,
  }
}
