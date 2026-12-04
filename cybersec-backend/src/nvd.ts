// Looks up a CVE in the NIST National Vulnerability Database (NVD), API 2.0.
// https://nvd.nist.gov/developers/vulnerabilities
// Without an API key NVD allows about 5 requests per 30 seconds; set NVD_API_KEY for more.
import { HttpError } from "./errors.js";

const NVD_URL = () => process.env.NVD_API_URL ?? "https://services.nvd.nist.gov/rest/json/cves/2.0";

export const CVE_PATTERN = /^CVE-\d{4}-\d{4,}$/;

interface CvssMetric {
  type?: string; // "Primary" (scored by NVD) or "Secondary" (by another source)
  cvssData?: { baseScore?: number; version?: string };
}
interface NvdCve {
  id: string;
  vulnStatus?: string;
  descriptions?: { lang: string; value: string }[];
  metrics?: Record<string, CvssMetric[] | undefined>;
}

export interface CveInfo {
  cve_code: string;
  description: string | null;
  cvss_score: number;
  cvss_version: string;
}

// CVSS v3.x first: it is what the catalog uses and what NVD scores most CVEs with; then v4.0, then v2.
const METRIC_ORDER = ["cvssMetricV31", "cvssMetricV30", "cvssMetricV40", "cvssMetricV2"];
const DESCRIPTION_MAX = 200; // the column is VARCHAR(200); the full text stays on NVD

/** The CVE's English description and CVSS base score. Throws 404 / 422 / 502 with a clear message. */
export async function fetchCve(code: string): Promise<CveInfo> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (process.env.NVD_API_KEY) headers.apiKey = process.env.NVD_API_KEY;

  let res: Response;
  try {
    res = await fetch(`${NVD_URL()}?cveId=${encodeURIComponent(code)}`, { headers, signal: AbortSignal.timeout(15_000) });
  } catch {
    throw new HttpError(502, "NVD did not answer. Try again in a moment");
  }
  if (res.status === 403 || res.status === 429) {
    throw new HttpError(503, "NVD's rate limit was reached. Wait 30 seconds and try again");
  }
  if (!res.ok) throw new HttpError(502, `NVD answered with an error (${res.status}). Try again later`);

  const body = (await res.json().catch(() => null)) as { vulnerabilities?: { cve: NvdCve }[] } | null;
  const cve = body?.vulnerabilities?.[0]?.cve;
  if (!cve) throw new HttpError(404, `${code} was not found in the NVD`);
  if (cve.vulnStatus === "Rejected") throw new HttpError(422, `${code} was rejected by NVD (it is not a valid CVE)`);

  for (const key of METRIC_ORDER) {
    const metrics = cve.metrics?.[key] ?? [];
    const metric = metrics.find((m) => m.type === "Primary") ?? metrics[0];
    const score = metric?.cvssData?.baseScore;
    if (typeof score === "number" && score >= 0 && score <= 10) {
      const text = cve.descriptions?.find((d) => d.lang === "en")?.value.trim().replace(/\s+/g, " ") ?? null;
      return {
        cve_code: cve.id,
        description: text && text.length > DESCRIPTION_MAX ? text.slice(0, DESCRIPTION_MAX - 1) + "…" : text,
        cvss_score: score,
        cvss_version: metric?.cvssData?.version ?? key.replace("cvssMetricV", "").replace(/^(\d)(\d)$/, "$1.$2"),
      };
    }
  }
  throw new HttpError(422, `${code} has no CVSS score in the NVD yet (it may still be under analysis)`);
}
