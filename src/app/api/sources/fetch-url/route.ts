import { NextRequest, NextResponse } from "next/server";
import { extractText } from "unpdf";

function htmlToPlainText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export async function POST(req: NextRequest) {
  try {
    const { url, title } = (await req.json()) as { url?: string; title?: string };
    if (!url || !/^https?:\/\//i.test(url)) {
      return NextResponse.json({ error: "Please provide a valid http(s) URL." }, { status: 400 });
    }

    const res = await fetch(url, {
      headers: {
        "User-Agent": "RE-Compass-Philippines-Beta/1.0",
      },
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: `Remote server returned HTTP ${res.status}. You may download the PDF and upload it directly.` },
        { status: 502 }
      );
    }

    const contentType = res.headers.get("content-type") || "";
    let extracted = "";

    if (contentType.includes("pdf") || url.toLowerCase().endsWith(".pdf")) {
      const buf = await res.arrayBuffer();
      const pdfResult = await extractText(new Uint8Array(buf), { mergePages: true });
      extracted = Array.isArray(pdfResult.text) ? pdfResult.text.join("\n\n") : String(pdfResult.text || "");
    } else {
      const html = await res.text();
      extracted = htmlToPlainText(html);
    }

    const cleaned = extracted.trim();
    if (!cleaned) {
      return NextResponse.json(
        { error: "Could not extract readable text from that URL." },
        { status: 422 }
      );
    }

    return NextResponse.json({
      title: title?.trim() || new URL(url).hostname + new URL(url).pathname.slice(0, 40),
      url,
      summary: cleaned.slice(0, 240) + (cleaned.length > 240 ? "…" : ""),
      content: cleaned.slice(0, 40000),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to fetch URL.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
