// A valid email address = the right format (Zod, in schemas.ts) AND a domain that exists and can
// receive mail. The second part catches typos a format check cannot, e.g. "name@gmail.con".
import { Resolver } from "node:dns/promises";
import { HttpError } from "./errors.js";

export interface DnsLookup {
  mx(domain: string): Promise<unknown[]>;
  a(domain: string): Promise<unknown[]>;
}

const resolver = new Resolver({ timeout: 3000, tries: 1 });
const systemDns: DnsLookup = {
  mx: (d) => resolver.resolveMx(d),
  a: (d) => resolver.resolve4(d),
};

const MISSING = new Set(["ENOTFOUND", "ENODATA", "NXDOMAIN"]);
const isMissing = (err: unknown) => MISSING.has((err as { code?: string }).code ?? "");

/**
 * Throws 400 when the email's domain does not exist or cannot receive mail.
 * A domain receives mail through its MX records or, failing those, its address (A) record.
 * If DNS itself cannot be reached, the address is accepted: a network problem must not block the user.
 * EMAIL_DOMAIN_CHECK=false turns the check off (the tests use made-up domains).
 */
export async function assertEmailDomainExists(email: string, dns: DnsLookup = systemDns) {
  if (process.env.EMAIL_DOMAIN_CHECK === "false") return;
  const domain = email.slice(email.lastIndexOf("@") + 1);
  const message = `The email domain "${domain}" does not exist or cannot receive mail. Check for a typo.`;
  try {
    if ((await dns.mx(domain)).length) return;
  } catch (err) {
    if (!isMissing(err)) return; // DNS unreachable or timed out: do not block
  }
  try {
    if ((await dns.a(domain)).length) return;
  } catch (err) {
    if (!isMissing(err)) return;
  }
  throw new HttpError(400, message);
}
