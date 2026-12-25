/** Trims PCI/driver boilerplate out of raw lspci/WMI adapter names for display. */
export function cleanGpuName(name: string): string {
  return name
    .replace(/\s*\[[0-9a-fA-F]{4}:[0-9a-fA-F]{4}\]/g, "")
    .replace(/\s*\(rev [0-9a-fA-F]+\)/gi, "")
    .replace(/\bCorporation\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}
