import { NextRequest, NextResponse } from "next/server";
import { extractText } from "unpdf";
import { validatePublicFetchUrl } from "@/lib/security/urlValidator";

const FETCH_TIMEOUT_MS = 12_000;
const MAX_REDIRECTS = 3;
const MAX_FETCH_BYTES = 5 * 1024 * 1024; // 5 MB

const REJECTED_CONTENT_PREFIXES = ["image/", "video/", "audio/"];
const REJECTED_CONTENT_TYPES = [
  "application/zip",
  "application/x-zip-compressed",
  "application/x-gzip",
  "application/x-msdownload",
];

function htmlToPlainText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function hasPdfSignature(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 5) return false;
  const header = new TextDecoder("ascii").decode(bytes.subarray(0, 1024));
  return header.includes("%PDF-");
}

async function readResponseWithLimit(
  res: Response,
  maxBytes: number
): Promise<Uint8Array> {
  const declaredLength = Number(res.headers.get("content-length") || "0");
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new Error("FILE_TOO_LARGE");
  }

  if (!res.body) {
    const ab = await res.arrayBuffer();
    if (ab.byteLength > maxBytes) throw new Error("FILE_TOO_LARGE");
    return new Uint8Array(ab);
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => {});
          throw new Error("FILE_TOO_LARGE");
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

export async function POST(req: NextRequest) {
  let body: { url?: string; title?: string };
  try {
    body = (await req.json()) as { url?: string; title?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  try {
    const initialCheck = await validatePublicFetchUrl(body.url || "");
    if (!initialCheck.ok) {
      return NextResponse.json({ error: initialCheck.error }, { status: initialCheck.status });
    }

    let currentUrl = initialCheck.url;
    let res: Response | null = null;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      res = await fetch(currentUrl.toString(), {
        headers: {
          "User-Agent": "RE-Compass-Philippines-Beta/1.0",
          Accept: "application/pdf, text/html, text/plain, application/json;q=0.8",
        },
        redirect: "manual",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        if (!location) {
          return NextResponse.json(
            { error: "Remote server returned an incomplete redirect response." },
            { status: 502 }
          );
        }
        if (hop === MAX_REDIRECTS) {
          return NextResponse.json(
            { error: "Too many redirects while fetching that URL. Please use the direct document URL." },
            { status: 502 }
          );
        }
        let nextRaw: string;
        try {
          nextRaw = new URL(location, currentUrl).toString();
        } catch {
          return NextResponse.json({ error: "Invalid redirect target returned by remote server." }, { status: 502 });
        }
        const hopCheck = await validatePublicFetchUrl(nextRaw);
        if (!hopCheck.ok) {
          return NextResponse.json({ error: hopCheck.error }, { status: hopCheck.status });
        }
        currentUrl = hopCheck.url;
        continue;
      }
      break;
    }

    if (!res) {
      return NextResponse.json({ error: "Unable to reach the remote URL." }, { status: 502 });
    }

    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        return NextResponse.json(
          {
            error: `Access blocked by remote server (HTTP ${res.status}). Download the file locally and use Upload PDF/TXT instead.`,
          },
          { status: 502 }
        );
      }
      if (res.status === 404) {
        return NextResponse.json(
          { error: "The requested document was not found at that URL (HTTP 404)." },
          { status: 404 }
        );
      }
      if (res.status === 429) {
        return NextResponse.json(
          { error: "Remote server is rate-limiting requests (HTTP 429). Please retry later or upload the PDF directly." },
          { status: 502 }
        );
      }
      return NextResponse.json(
        { error: `Remote server returned HTTP ${res.status}. You may download the PDF and upload it directly.` },
        { status: 502 }
      );
    }

    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    if (
      REJECTED_CONTENT_PREFIXES.some((prefix) => contentType.startsWith(prefix)) ||
      REJECTED_CONTENT_TYPES.some((t) => contentType.includes(t))
    ) {
      return NextResponse.json(
        { error: `Unsupported remote content type (${contentType || "binary"}). Please link to an HTML page, plain text, or PDF.` },
        { status: 415 }
      );
    }

    let bytes: Uint8Array;
    try {
      bytes = await readResponseWithLimit(res, MAX_FETCH_BYTES);
    } catch (sizeErr) {
      if (sizeErr instanceof Error && sizeErr.message === "FILE_TOO_LARGE") {
        return NextResponse.json(
          { error: "Remote document exceeds the 5 MB fetch limit. Please download it and upload a shorter excerpt." },
          { status: 413 }
        );
      }
      throw sizeErr;
    }

    if (bytes.byteLength === 0) {
      return NextResponse.json(
        { error: "The remote URL returned an empty response." },
        { status: 422 }
      );
    }

    const isPdf =
      contentType.includes("application/pdf") ||
      currentUrl.pathname.toLowerCase().endsWith(".pdf") ||
      hasPdfSignature(bytes);

    let extracted = "";

    if (isPdf) {
      if (!hasPdfSignature(bytes)) {
        return NextResponse.json(
          { error: "The URL did not return a valid PDF file (it may be an interstitial HTML login or block page)." },
          { status: 422 }
        );
      }
      try {
        const pdfResult = await extractText(bytes, { mergePages: true });
        extracted = Array.isArray(pdfResult.text)
          ? pdfResult.text.join("\n\n")
          : String(pdfResult.text || "");
      } catch (pdfErr) {
        const detail = pdfErr instanceof Error ? pdfErr.message.toLowerCase() : "";
        if (detail.includes("password") || detail.includes("encrypt")) {
          return NextResponse.json(
            { error: "This remote PDF is password-protected or encrypted and cannot be extracted." },
            { status: 422 }
          );
        }
        return NextResponse.json(
          { error: "Could not parse the remote PDF (it may be corrupted or unsupported)." },
          { status: 422 }
        );
      }
    } else if (
      contentType &&
      !contentType.includes("text/") &&
      !contentType.includes("html") &&
      !contentType.includes("xml") &&
      !contentType.includes("json")
    ) {
      return NextResponse.json(
        { error: `Unsupported content type (${contentType}). Please link to a PDF, HTML, or text document.` },
        { status: 415 }
      );
    } else {
      const rawText = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
      extracted = contentType.includes("html") || /<html[\s>]|<body[\s>]/i.test(rawText)
        ? htmlToPlainText(rawText)
        : rawText.replace(/\u0000/g, "").trim();
    }

    const cleaned = extracted.replace(/\s+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    if (!cleaned) {
      return NextResponse.json(
        { error: "Could not extract readable text from that URL (it may be a scanned image PDF or client-rendered page)." },
        { status: 422 }
      );
    }

    const safeTitle =
      body.title?.trim() || currentUrl.hostname + currentUrl.pathname.slice(0, 40);

    return NextResponse.json({
      title: safeTitle,
      url: currentUrl.toString(),
      summary: cleaned.slice(0, 240).replace(/\n/g, " ") + (cleaned.length > 240 ? "…" : ""),
      content: cleaned.slice(0, 40000),
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError" || err.message.toLowerCase().includes("timed out"))
    ) {
      return NextResponse.json(
        { error: "The remote server took too long to respond (12s timeout). Try again or upload the document directly." },
        { status: 504 }
      );
    }
    const msg = err instanceof Error ? err.message : "Failed to fetch URL.";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
