import dns from "dns/promises";
import net from "net";

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata",
  "metadata.google.internal",
  "metadata.goog",
]);

function normalizeIpv4Literal(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return ((nums[0] << 24) >>> 0) + (nums[1] << 16) + (nums[2] << 8) + nums[3];
}

function isPrivateIpv4Number(addr: number): boolean {
  const b0 = (addr >>> 24) & 0xff;
  const b1 = (addr >>> 16) & 0xff;
  const b2 = (addr >>> 8) & 0xff;

  if (b0 === 0) return true; // 0.0.0.0/8 ("this network")
  if (b0 === 10) return true; // 10.0.0.0/8 RFC 1918
  if (b0 === 100 && b1 >= 64 && b1 <= 127) return true; // 100.64.0.0/10 CGNAT
  if (b0 === 127) return true; // 127.0.0.0/8 loopback
  if (b0 === 169 && b1 === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (b0 === 172 && b1 >= 16 && b1 <= 31) return true; // 172.16.0.0/12 RFC 1918
  if (b0 === 192 && b1 === 0 && b2 === 0) return true; // 192.0.0.0/24 IETF protocol
  if (b0 === 192 && b1 === 0 && b2 === 2) return true; // 192.0.2.0/24 TEST-NET-1
  if (b0 === 192 && b1 === 168) return true; // 192.168.0.0/16 RFC 1918
  if (b0 === 198 && (b1 === 18 || b1 === 19)) return true; // 198.18.0.0/15 benchmarking
  if (b0 === 198 && b1 === 51 && b2 === 100) return true; // 198.51.100.0/24 TEST-NET-2
  if (b0 === 203 && b1 === 0 && b2 === 113) return true; // 203.0.113.0/24 TEST-NET-3
  if (b0 >= 224) return true; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved/broadcast

  return false;
}

/**
 * Returns true if an IPv4 or IPv6 literal falls in loopback, private, link-local,
 * carrier-grade NAT, multicast, documentation, or unspecified ranges.
 */
export function isPrivateOrReservedIp(ipRaw: string): boolean {
  const clean = ipRaw.trim().replace(/^\[|\]$/g, "").split("%")[0].toLowerCase();
  if (!clean) return true;

  if (net.isIPv4(clean)) {
    const num = normalizeIpv4Literal(clean);
    return num === null ? true : isPrivateIpv4Number(num);
  }

  if (net.isIPv6(clean)) {
    // Handle IPv4-mapped IPv6 addresses (::ffff:127.0.0.1 or ::ffff:7f00:1)
    if (clean.startsWith("::ffff:")) {
      const tail = clean.slice(7);
      if (net.isIPv4(tail)) {
        const num = normalizeIpv4Literal(tail);
        return num === null ? true : isPrivateIpv4Number(num);
      }
      const hexMatch = tail.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
      if (hexMatch) {
        const hi = parseInt(hexMatch[1], 16);
        const lo = parseInt(hexMatch[2], 16);
        const num = (((hi << 16) | lo) >>> 0);
        return isPrivateIpv4Number(num);
      }
    }

    if (clean === "::" || clean === "::1") return true;
    if (clean.startsWith("fc") || clean.startsWith("fd")) return true; // fc00::/7 ULA
    if (
      clean.startsWith("fe8") ||
      clean.startsWith("fe9") ||
      clean.startsWith("fea") ||
      clean.startsWith("feb")
    ) {
      return true; // fe80::/10 link-local
    }
    if (clean.startsWith("ff")) return true; // ff00::/8 multicast
    if (clean.startsWith("2001:db8:")) return true; // documentation range

    return false;
  }

  return true;
}

export type UrlValidationResult =
  | { ok: true; url: URL }
  | { ok: false; error: string; status: number };

/**
 * Validates that a user-supplied URL uses http(s), omits embedded credentials,
 * avoids internal/reserved hostnames, and resolves exclusively to public IPs.
 */
export async function validatePublicFetchUrl(
  rawUrl: string,
  options?: { skipDns?: boolean }
): Promise<UrlValidationResult> {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    return { ok: false, error: "Please provide a valid http(s) URL.", status: 400 };
  }

  const trimmed = rawUrl.trim();
  if (trimmed.length > 2048) {
    return { ok: false, error: "URL exceeds maximum length (2048 characters).", status: 400 };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "Please provide a valid http(s) URL.", status: 400 };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      ok: false,
      error: "Only http:// and https:// URLs are supported.",
      status: 400,
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      error: "URLs with embedded username or password credentials are not allowed.",
      status: 400,
    };
  }

  const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (!host) {
    return { ok: false, error: "URL hostname is missing.", status: 400 };
  }

  if (
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".localdomain")
  ) {
    return {
      ok: false,
      error: "Only publicly reachable URLs are allowed; local or internal addresses cannot be fetched.",
      status: 400,
    };
  }

  const cleanHostIp = host.replace(/^\[|\]$/g, "");
  if (net.isIP(cleanHostIp)) {
    if (isPrivateOrReservedIp(cleanHostIp)) {
      return {
        ok: false,
        error: "Only publicly reachable URLs are allowed; private or reserved IP addresses cannot be fetched.",
        status: 400,
      };
    }
    return { ok: true, url: parsed };
  }

  if (options?.skipDns) {
    return { ok: true, url: parsed };
  }

  try {
    const records = await dns.lookup(host, { all: true, verbatim: true });
    if (!records.length) {
      return {
        ok: false,
        error: `Could not resolve hostname "${host}". Please check the URL and try again.`,
        status: 400,
      };
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        return {
          ok: false,
          error: "Only publicly reachable URLs are allowed; this hostname resolves to an internal address.",
          status: 400,
        };
      }
    }
  } catch {
    return {
      ok: false,
      error: `Could not resolve hostname "${host}". Please check the URL or upload the document directly.`,
      status: 400,
    };
  }

  return { ok: true, url: parsed };
}
