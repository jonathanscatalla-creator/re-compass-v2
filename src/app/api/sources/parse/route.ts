import { NextRequest, NextResponse } from "next/server";
import { extractText } from "unpdf";

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

function hasPdfSignature(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 5) return false;
  const header = new TextDecoder("ascii").decode(bytes.subarray(0, 1024));
  return header.includes("%PDF-");
}

export async function POST(req: NextRequest) {
  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: "Invalid multipart upload payload." }, { status: 400 });
  }

  try {
    const file = formData.get("file");

    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: "No file uploaded." }, { status: 400 });
    }

    if (file.size === 0) {
      return NextResponse.json({ error: "The uploaded file is empty." }, { status: 400 });
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "Uploaded file exceeds the 15 MB limit. Please upload a smaller or excerpted document." },
        { status: 413 }
      );
    }

    const name = file.name || "uploaded-document";
    const ext = name.split(".").pop()?.toLowerCase() || "";
    const arrayBuffer = await file.arrayBuffer();
    if (arrayBuffer.byteLength === 0) {
      return NextResponse.json({ error: "The uploaded file is empty." }, { status: 400 });
    }

    let extractedText = "";

    if (ext === "pdf") {
      const bytes = new Uint8Array(arrayBuffer);
      if (!hasPdfSignature(bytes)) {
        return NextResponse.json(
          { error: "This file does not appear to be a valid PDF document." },
          { status: 400 }
        );
      }

      try {
        const pdfResult = await extractText(bytes, { mergePages: true });
        extractedText = Array.isArray(pdfResult.text)
          ? pdfResult.text.join("\n\n")
          : String(pdfResult.text || "");
      } catch (pdfErr) {
        const detail = pdfErr instanceof Error ? pdfErr.message.toLowerCase() : "";
        if (detail.includes("password") || detail.includes("encrypt")) {
          return NextResponse.json(
            {
              error:
                "This PDF is password-protected or encrypted. Please unlock it or export plain text before uploading.",
            },
            { status: 422 }
          );
        }
        return NextResponse.json(
          {
            error:
              "Could not parse this PDF file (it may be corrupted or use an unsupported format).",
          },
          { status: 422 }
        );
      }
    } else if (["txt", "md", "csv", "json"].includes(ext)) {
      extractedText = new TextDecoder("utf-8", { fatal: false })
        .decode(arrayBuffer)
        .replace(/\u0000/g, "");
    } else {
      return NextResponse.json(
        { error: "Unsupported file type. Please upload a .pdf, .txt, .md, .csv, or .json file." },
        { status: 400 }
      );
    }

    const cleaned = extractedText.replace(/\s+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    if (!cleaned) {
      return NextResponse.json(
        {
          error:
            "No readable text could be extracted from this file (it may be empty or a scanned image PDF).",
        },
        { status: 422 }
      );
    }

    return NextResponse.json({
      filename: name,
      charCount: cleaned.length,
      summary: cleaned.slice(0, 240).replace(/\n/g, " ") + (cleaned.length > 240 ? "…" : ""),
      content: cleaned.slice(0, 40000),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to parse uploaded file.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
