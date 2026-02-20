/**
 * PDF Text Extraction using pdf.js
 *
 * Loads pdf.js via fetch+eval and creates blob worker to avoid CSP issues.
 * CSP allows 'unsafe-eval' so we can fetch the code and eval it.
 */

const PDFJS_VERSION = '3.11.174'
const PDFJS_CDN = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}`

let pdfjsLib: any = null

async function loadPdfJs(): Promise<any> {
  if (pdfjsLib) return pdfjsLib

  // Fetch and eval main library (CSP allows 'unsafe-eval')
  const mainResponse = await fetch(`${PDFJS_CDN}/pdf.min.js`)
  const mainCode = await mainResponse.text()
  // eslint-disable-next-line no-eval
  eval(mainCode)

  pdfjsLib = (window as any).pdfjsLib
  if (!pdfjsLib) {
    throw new Error('pdf.js not available after eval')
  }

  // Fetch worker code and create blob URL (avoids CSP blocking CDN worker)
  const workerResponse = await fetch(`${PDFJS_CDN}/pdf.worker.min.js`)
  const workerCode = await workerResponse.text()
  const workerBlob = new Blob([workerCode], { type: 'application/javascript' })
  const workerUrl = URL.createObjectURL(workerBlob)

  pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl
  return pdfjsLib
}

export interface PDFExtractionResult {
  text: string
  pageCount: number
  metadata: {
    title?: string
    author?: string
    subject?: string
    keywords?: string
    creationDate?: Date
    modificationDate?: Date
  }
}

export async function extractPDFText(file: File): Promise<PDFExtractionResult> {
  const pdfjs = await loadPdfJs()
  const arrayBuffer = await file.arrayBuffer()
  const pdf = await pdfjs.getDocument({ data: arrayBuffer }).promise

  const metadata = await pdf.getMetadata()
  const info = (metadata?.info || {}) as Record<string, unknown>

  const textParts: string[] = []
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i)
    const textContent = await page.getTextContent()
    const pageText = textContent.items
      .map((item: unknown) => (item as { str: string }).str)
      .join(' ')
    textParts.push(pageText)
  }

  return {
    text: textParts.join('\n\n'),
    pageCount: pdf.numPages,
    metadata: {
      title: (info.Title as string) || undefined,
      author: (info.Author as string) || undefined,
      subject: (info.Subject as string) || undefined,
      keywords: (info.Keywords as string) || undefined,
      creationDate: info.CreationDate ? new Date(info.CreationDate as string) : undefined,
      modificationDate: info.ModDate ? new Date(info.ModDate as string) : undefined,
    }
  }
}

export function isPDF(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
}
