import { NextRequest, NextResponse } from "next/server";
import { extractText } from "unpdf";

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file");

    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: "No file uploaded." }, { status: 400 });
    }

    const name = file.name;
    const ext = name.split(".").pop()?.toLowerCase() || "";
    const arrayBuffer = await file.arrayBuffer();

    let extractedText = "";

    if (ext === "pdf") {
      const pdfResult = await extractText(new Uint8Array(arrayBuffer), { mergePages: true });
      extractedText = Array.isArray(pdfResult.text) ? pdfResult.text.join("\n\n") : String(pdfResult.text || "");
    } else if (["txt", "md", "csv", "json"].includes(ext)) {
      extractedText = new TextDecoder("utf-8").decode(arrayBuffer);
    } else {
      return NextResponse.json(
        { error: "Unsupported file type. Please upload a .pdf, .txt, .md, or .csv file." },
        { status: 400 }
      );
    }

    const cleaned = extractedText.replace(/\s+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    if (!cleaned) {
      return NextResponse.json(
        { error: "No readable text could be extracted from this file (it may be a scanned image PDF)." },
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
