/** Neutralize spreadsheet formula prefixes (=, +, -, @, tab, CR) in CSV cells. */
export function neutralizeFormula(raw: string): string {
  return /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
}
