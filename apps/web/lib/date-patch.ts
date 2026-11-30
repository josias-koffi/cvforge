import {
  educationDateText,
  formatPartialDate,
  formatPeriod,
  resolvePeriodText,
  type Locale,
} from "@cvforge/types"

export type DateSpecKeys = { key: string; legacyKey: string }
export type PeriodSpecKeys = {
  currentKey: string
  endKey: string
  /** Absent : l'ancien champ unique (profil) reçoit la période complète. */
  legacyEndKey?: string
  legacyStartKey: string
  /**
   * Formation : l'ancienne date unique structurée. Elle sert de date de fin tant
   * qu'aucune période n'est saisie, puis suit la fin ; l'ancien texte se lit
   * alors « 2023 – En cours ».
   */
  legacyDateKey?: string
}
export type PeriodChange = { current?: boolean; end?: string; start?: string }

/** Écrit la date structurée et régénère l'ancien texte, dans la langue du document. */
export function datePatch(spec: DateSpecKeys, value: string, locale: Locale) {
  return { [spec.key]: value, [spec.legacyKey]: formatPartialDate(value, locale) }
}

export function periodPatch(
  spec: PeriodSpecKeys & { startKey: string },
  item: Record<string, unknown>,
  change: PeriodChange,
  locale: Locale
) {
  const next = {
    current: change.current ?? item[spec.currentKey] === true,
    end: change.end ?? String(item[spec.endKey] || periodLegacyEnd(spec, item)),
    start: change.start ?? String(item[spec.startKey] ?? ""),
  }
  if (next.current) next.end = ""
  const patch: Record<string, unknown> = {
    [spec.currentKey]: next.current,
    [spec.endKey]: next.end,
    [spec.startKey]: next.start,
  }
  if (spec.legacyDateKey) {
    patch[spec.legacyDateKey] = next.end
    patch[spec.legacyStartKey] = educationDateText({ ...next, year: "" }, locale)
  } else if (spec.legacyEndKey) {
    const text = resolvePeriodText(next, "", "", locale)
    patch[spec.legacyStartKey] = text.start
    patch[spec.legacyEndKey] = text.end
  } else {
    patch[spec.legacyStartKey] = formatPeriod(next, locale)
  }
  return patch
}

/** L'ancienne date unique d'une formation, tant qu'aucune période n'a été saisie. */
export function periodLegacyEnd(spec: PeriodSpecKeys, item: Record<string, unknown>) {
  const hasPeriod = Boolean(item[spec.endKey] || item[spec.currentKey] === true)
  return spec.legacyDateKey && !hasPeriod ? String(item[spec.legacyDateKey] ?? "") : ""
}
