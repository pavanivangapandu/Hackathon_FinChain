import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import { getServerSecret } from './auth.ts';

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

export interface DocumentVerificationOutcome {
  isValid: boolean;
  detectedDocumentType: string;
  confidence: 'high' | 'medium' | 'low';
  reason: string;
}

const DEMO_HMAC_SECRET = getServerSecret();

export function signDemoDocumentPayload(
  userId: string,
  documentType: string,
  contentHash: string
): string {
  return crypto
    .createHmac('sha256', DEMO_HMAC_SECRET)
    .update(`${userId}:${documentType}:${contentHash}`)
    .digest('hex');
}

export function verifyDemoDocumentSignature(
  userId: string,
  documentType: string,
  contentHash: string,
  signature: unknown
): boolean {
  if (typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature)) {
    return false;
  }
  const expected = signDemoDocumentPayload(userId, documentType, contentHash);
  const actualBuf = Buffer.from(signature, 'hex');
  const expectedBuf = Buffer.from(expected, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function signVerifiedDocumentPayload(
  userId: string,
  documentType: string,
  contentHash: string
): string {
  return crypto
    .createHmac('sha256', DEMO_HMAC_SECRET)
    .update(`verified:${userId}:${documentType}:${contentHash}`)
    .digest('hex');
}

export function verifyVerifiedDocumentSignature(
  userId: string,
  documentType: string,
  contentHash: string,
  token: unknown
): boolean {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/i.test(token)) {
    return false;
  }
  const expected = signVerifiedDocumentPayload(userId, documentType, contentHash);
  const actualBuf = Buffer.from(token, 'hex');
  const expectedBuf = Buffer.from(expected, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function getVerificationPrompt(documentType: string): {
  systemInstruction: string;
  userPrompt: string;
} {
  if (documentType === 'Identity Proof') {
    return {
      systemInstruction:
        'You are a strict KYC Aadhaar verification specialist for a regulated Indian lending platform. Never approve random photos, screenshots, non-Aadhaar cards, or unrelated PDFs.',
      userPrompt: `Examine this uploaded file carefully.
Is this genuinely an Indian Aadhaar Card (issued by UIDAI / Unique Identification Authority of India / Government of India)?
Look for authentic Aadhaar indicators such as UIDAI / Aadhaar / आधार branding, Government of India header, Aadhaar layout with holder details, QR code, or 12-digit / masked XXXX XXXX NNNN Aadhaar number format.
Set isValid=true ONLY if it is clearly an Aadhaar card.
Set isValid=false if it is a random photo, selfie, scenery, meme, invoice, blank document, college PDF, PAN card, driving license, or any other non-Aadhaar file.
Provide a short, clear user-facing reason explaining what was detected.`,
    };
  }

  if (documentType === 'Income Proof') {
    return {
      systemInstruction:
        'You are a strict financial underwriting document verifier. Approve only genuine income verification documents.',
      userPrompt: `Examine this uploaded file carefully.
Is this genuinely an Income Proof document (such as a Salary Slip / Payslip, Bank Account Statement showing transactions/balances, Form 16, Income Tax Return / ITR, or official business revenue statement)?
Set isValid=true ONLY if it is a legitimate income/financial earnings document.
Set isValid=false if it is a random photo, selfie, meme, blank page, ID card, or unrelated PDF/text.
Provide a short, clear user-facing reason explaining what was detected.`,
    };
  }

  if (documentType === 'Borrower Signature') {
    return {
      systemInstruction:
        'You are a KYC signature verification specialist for a regulated digital lending platform. Approve only genuine handwritten signatures (scanned/photographed on paper or digitally signed on a white signature pad). Never approve random photos, selfies, scenery, Aadhaar cards, blank images, or unrelated PDFs.',
      userPrompt: `Examine this uploaded file carefully.
Is this genuinely a handwritten signature of a borrower (either a scanned/photographed signature on paper or handwritten signature strokes on a white digital signature pad)?
Set isValid=true ONLY if it clearly depicts a handwritten signature.
Set isValid=false if it is blank/empty, a random photo, face/selfie, Aadhaar/ID card, invoice, or unrelated text/PDF.
Provide a short, clear user-facing reason explaining what was detected.`,
    };
  }

  return {
    systemInstruction:
      'You are a KYC supporting document verifier for loan applications.',
    userPrompt: `Examine this uploaded file carefully.
Is this a legitimate loan-supporting document (such as a PAN card, address/utility bill, tuition/admission fee letter, medical estimate, or business invoice)?
Set isValid=false if it is a random photo, selfie, meme, blank file, or completely unrelated content.
Provide a short, clear user-facing reason explaining what was detected.`,
  };
}

export async function verifyUploadedDocumentWithGemini(params: {
  documentType: 'Identity Proof' | 'Income Proof' | 'Borrower Signature' | 'Supporting Document';
  mimeType: string;
  base64Data: string;
  fileBytes: Buffer;
}): Promise<DocumentVerificationOutcome> {
  const { documentType, mimeType, base64Data, fileBytes } = params;

  // Identity Proof (Aadhaar Card) and Borrower Signature cannot be plain .txt files
  if ((documentType === 'Identity Proof' || documentType === 'Borrower Signature') && mimeType === 'text/plain') {
    return {
      isValid: false,
      detectedDocumentType: 'Plain Text File',
      confidence: 'high',
      reason:
        documentType === 'Identity Proof'
          ? 'Plain text files are not accepted for Aadhaar verification. Please upload an Aadhaar Card image (PNG/JPG) or PDF.'
          : 'Plain text files are not accepted for Borrower Signature. Please upload a signature image/PDF or draw your signature on the pad.',
    };
  }

  if (!ai) {
    throw new Error(
      'Document verification AI service is not configured (GEMINI_API_KEY is missing in Settings > Secrets).'
    );
  }

  const { systemInstruction, userPrompt } = getVerificationPrompt(documentType);

  const inputBlocks: Array<
    | { type: 'image'; mime_type: string; data: string }
    | { type: 'document'; mime_type: string; data: string }
    | { type: 'text'; text: string }
  > = [];

  if (mimeType === 'image/png' || mimeType === 'image/jpeg') {
    inputBlocks.push({
      type: 'image',
      mime_type: mimeType,
      data: base64Data,
    });
    inputBlocks.push({ type: 'text', text: userPrompt });
  } else if (mimeType === 'application/pdf') {
    inputBlocks.push({
      type: 'document',
      mime_type: 'application/pdf',
      data: base64Data,
    });
    inputBlocks.push({ type: 'text', text: userPrompt });
  } else if (mimeType === 'text/plain') {
    const excerpt = fileBytes.toString('utf8').slice(0, 6000);
    inputBlocks.push({
      type: 'text',
      text: `${userPrompt}\n\nDocument Text Content:\n"""\n${excerpt}\n"""`,
    });
  } else {
    return {
      isValid: false,
      detectedDocumentType: mimeType || 'Unsupported File',
      confidence: 'high',
      reason: `Unsupported file format (${mimeType}).`,
    };
  }

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    input: inputBlocks,
    system_instruction: systemInstruction,
    generation_config: { thinking_level: 'low' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          isValid: {
            type: 'boolean',
            description: 'True only if the document strictly matches the requested category.',
          },
          detectedDocumentType: {
            type: 'string',
            description: 'Short label of what the uploaded file actually depicts.',
          },
          confidence: {
            type: 'string',
            description: 'One of: high, medium, low.',
          },
          reason: {
            type: 'string',
            description: 'Concise 1-sentence explanation for the user.',
          },
        },
        required: ['isValid', 'detectedDocumentType', 'confidence', 'reason'],
      },
    },
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('Document verification service returned an empty response. Please try again.');
  }

  const parsed = JSON.parse(rawText) as Partial<DocumentVerificationOutcome>;
  const confidence: 'high' | 'medium' | 'low' =
    parsed.confidence === 'high' || parsed.confidence === 'medium' || parsed.confidence === 'low'
      ? parsed.confidence
      : 'medium';

  return {
    isValid: Boolean(parsed.isValid),
    detectedDocumentType:
      typeof parsed.detectedDocumentType === 'string' && parsed.detectedDocumentType.trim()
        ? parsed.detectedDocumentType.trim()
        : 'Unknown Document',
    confidence,
    reason:
      typeof parsed.reason === 'string' && parsed.reason.trim()
        ? parsed.reason.trim()
        : parsed.isValid
        ? 'Document verified.'
        : 'Document does not match the required verification category.',
  };
}
