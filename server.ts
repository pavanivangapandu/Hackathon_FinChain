import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AuditReport,
  EmploymentType,
  IpfsDocument,
  Loan,
  PublicUser,
  RepaymentHistory,
  RepaymentMethod,
  UserRole,
} from './src/types.ts';
import {
  type AuthenticatedRequest,
  createAuthMiddleware,
  requireRole,
  signJwt,
  verifyPassword,
} from './server/auth.ts';
import {
  buildLoanAgreementText,
  CHAIN_ID,
  computeIpfsCid,
  CONTRACT_ADDRESS,
  NETWORK_NAME,
  SOLIDITY_CONTRACT_SOURCE,
  verifyLoanLedgerChain,
} from './server/cryptoLedger.ts';
import { db, generateInstallmentSchedule } from './server/db.ts';
import {
  type DocumentVerificationOutcome,
  signDemoDocumentPayload,
  signVerifiedDocumentPayload,
  verifyDemoDocumentSignature,
  verifyUploadedDocumentWithGemini,
  verifyVerifiedDocumentSignature,
} from './server/docVerifier.ts';
import { evaluateCreditRisk } from './server/mlModel.ts';

const PORT = 3000;
const VALID_ROLES: UserRole[] = ['borrower', 'lender', 'auditor'];
const VALID_EMPLOYMENT: EmploymentType[] = ['salaried', 'self_employed', 'business_owner', 'freelancer'];
const VALID_HISTORY: RepaymentHistory[] = ['excellent', 'good', 'average', 'poor', 'no_history'];

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isPositiveFiniteNumber(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val > 0;
}

function isValidPhone(phone: string): boolean {
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 15 && /^[0-9+\-\s()]{8,24}$/.test(phone.trim());
}

function isValidAvatarDataUrl(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(val);
  if (!match) return false;
  const bytes = Buffer.from(match[2], 'base64');
  return bytes.length > 0 && bytes.length <= 1024 * 1024;
}

function isLoanVisibleToUser(loan: Loan, user: { id: string; role: UserRole }): boolean {
  if (user.role === 'auditor') return true;
  if (user.role === 'borrower') return loan.borrowerId === user.id;
  if (loan.lenderDecision?.lenderId === user.id) return true;
  if (
    (loan.status === 'pending' || loan.status === 'under_review') &&
    (!loan.targetLenderId || loan.targetLenderId === user.id)
  ) {
    return true;
  }
  return false;
}

const ALLOWED_UPLOAD_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'text/plain',
]);
const ALLOWED_UPLOAD_DOC_TYPES = new Set([
  'Identity Proof',
  'Income Proof',
  'Borrower Signature',
  'Supporting Document',
]);
const REQUIRED_UPLOAD_DOC_TYPES = [
  'Identity Proof',
  'Income Proof',
  'Borrower Signature',
] as const;
const VALID_REPAYMENT_METHODS = new Set<RepaymentMethod>([
  'wallet',
  'upi_phonepe',
  'upi_gpay',
  'upi_id',
]);
const UPI_ID_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z]{2,32}$/;

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '8mb' }));

  const requireAuth = createAuthMiddleware(db.findUserById);

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, network: NETWORK_NAME, chainId: CHAIN_ID });
  });

  // Public smart contract reference
  app.get('/api/contract/source', (_req, res) => {
    res.json({
      contractAddress: CONTRACT_ADDRESS,
      network: NETWORK_NAME,
      chainId: CHAIN_ID,
      source: SOLIDITY_CONTRACT_SOURCE,
    });
  });

  // Auth: Register
  app.post('/api/auth/register', (req, res) => {
    const { name, email, password, role, organization, phone, address } = req.body ?? {};
    if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80) {
      res.status(400).json({ error: 'Please provide a valid full name (2–80 characters).' });
      return;
    }
    if (typeof email !== 'string' || !isValidEmail(email.trim())) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
      return;
    }
    if (!VALID_ROLES.includes(role)) {
      res.status(400).json({ error: 'Role must be borrower, lender, or auditor.' });
      return;
    }
    if (typeof phone === 'string' && phone.trim().length > 0 && !isValidPhone(phone)) {
      res.status(400).json({ error: 'Please provide a valid phone number (10–15 digits).' });
      return;
    }
    if (typeof address === 'string' && address.trim().length > 240) {
      res.status(400).json({ error: 'Address must be 240 characters or fewer.' });
      return;
    }
    if (db.findStoredUserByEmail(email.trim())) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const user = db.createUser({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      password,
      role,
      organization: typeof organization === 'string' ? organization.trim().slice(0, 80) : undefined,
      phone: typeof phone === 'string' && phone.trim() ? phone.trim() : undefined,
      address: typeof address === 'string' && address.trim() ? address.trim() : undefined,
    });
    const token = signJwt(user);
    res.status(201).json({ token, user });
  });

  // Auth: Login
  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const stored = db.findStoredUserByEmail(email.trim());
    if (!stored || !verifyPassword(password, stored.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const user = db.toPublicUser(stored);
    const token = signJwt(user);
    res.json({ token, user });
  });

  // Auth: Me
  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user });
  });

  // Profile: Update own contact details & photo
  app.post('/api/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const { name, organization, phone, address, avatarDataUrl } = req.body ?? {};

    const patch: {
      name?: string;
      organization?: string;
      phone?: string;
      address?: string;
      avatarDataUrl?: string | null;
    } = {};

    if (name !== undefined) {
      if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80) {
        res.status(400).json({ error: 'Full name must be between 2 and 80 characters.' });
        return;
      }
      patch.name = name.trim();
    }
    if (organization !== undefined) {
      if (typeof organization !== 'string' || organization.trim().length > 80) {
        res.status(400).json({ error: 'Organization must be 80 characters or fewer.' });
        return;
      }
      patch.organization = organization.trim();
    }
    if (phone !== undefined) {
      if (typeof phone !== 'string') {
        res.status(400).json({ error: 'Invalid phone number format.' });
        return;
      }
      if (phone.trim().length > 0 && !isValidPhone(phone)) {
        res.status(400).json({ error: 'Please enter a valid phone number (10–15 digits).' });
        return;
      }
      patch.phone = phone.trim();
    }
    if (address !== undefined) {
      if (typeof address !== 'string' || address.trim().length > 240) {
        res.status(400).json({ error: 'Address must be 240 characters or fewer.' });
        return;
      }
      patch.address = address.trim();
    }
    if (avatarDataUrl !== undefined) {
      if (avatarDataUrl === null || avatarDataUrl === '') {
        patch.avatarDataUrl = null;
      } else if (!isValidAvatarDataUrl(avatarDataUrl)) {
        res.status(400).json({
          error: 'Profile photo must be a valid PNG, JPG, or WEBP image (max 1 MB).',
        });
        return;
      } else {
        patch.avatarDataUrl = avatarDataUrl;
      }
    }

    const updated = db.updateUserProfile(user.id, patch);
    if (!updated) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }
    res.json({ user: updated });
  });

  // Directory: List registered lenders for borrower selection
  app.get('/api/lenders', requireAuth, (_req: AuthenticatedRequest, res) => {
    const lenders = db
      .listPublicUsers()
      .filter((u) => u.role === 'lender')
      .map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        organization: u.organization,
        phone: u.phone,
        address: u.address,
        avatarDataUrl: u.avatarDataUrl,
        walletAddress: u.walletAddress,
      }));
    res.json({ lenders });
  });

  // Directory: Role-scoped participant contact details (phone, address, email, photo)
  app.get('/api/contacts', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const state = db.getSnapshot();
    const allUsers = db.listPublicUsers();
    const visibleLoanBorrowerIds = new Set(
      state.loans.filter((l) => isLoanVisibleToUser(l, user)).map((l) => l.borrowerId)
    );

    const contacts = allUsers.filter((other) => {
      if (other.id === user.id) return false;
      if (user.role === 'borrower') {
        return other.role === 'lender' || other.role === 'auditor';
      }
      if (user.role === 'lender') {
        return (
          other.role === 'auditor' ||
          (other.role === 'borrower' && visibleLoanBorrowerIds.has(other.id))
        );
      }
      // Auditor sees all participants
      return true;
    });

    res.json({ contacts });
  });

  // Loans: List (RBAC + per-lender filtered)
  app.get('/api/loans', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const state = db.getSnapshot();
    const visibleLoans = state.loans.filter((l) => isLoanVisibleToUser(l, user));
    const sorted = [...visibleLoans].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    res.json({ loans: sorted });
  });

  // Loans: Single Loan + Event History (RBAC + per-lender checked)
  app.get('/api/loans/:loanId', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const state = db.getSnapshot();
    const loan = state.loans.find((l) => l.loanId === req.params.loanId);
    if (!loan) {
      res.status(404).json({ error: 'Loan record not found.' });
      return;
    }
    if (!isLoanVisibleToUser(loan, user)) {
      res.status(403).json({
        error:
          user.role === 'borrower'
            ? 'Borrowers may only view their own loan applications.'
            : 'Access denied: this loan belongs to another lender portfolio.',
      });
      return;
    }
    const events = state.loanEvents
      .filter((e) => e.loanId === loan.loanId)
      .sort((a, b) => a.sequence - b.sequence);
    res.json({ loan, events });
  });

  // Documents: Real-time AI verification before attaching (Borrower ONLY)
  app.post(
    '/api/documents/verify',
    requireAuth,
    requireRole('borrower'),
    async (req: AuthenticatedRequest, res) => {
      const { documentType, filename, mimeType, base64Data } = req.body ?? {};
      const docType = typeof documentType === 'string' ? documentType : '';
      const rawFilename = typeof filename === 'string' ? filename : '';
      const cleanMime = typeof mimeType === 'string' ? mimeType : '';
      const cleanBase64 = typeof base64Data === 'string' ? base64Data : '';

      if (!ALLOWED_UPLOAD_DOC_TYPES.has(docType)) {
        res.status(400).json({ error: 'Invalid supporting document category.' });
        return;
      }
      if (!ALLOWED_UPLOAD_MIME_TYPES.has(cleanMime)) {
        res.status(400).json({
          error: `Unsupported file type (${cleanMime || 'unknown'}). Allowed: PDF, PNG, JPG, TXT.`,
        });
        return;
      }
      if ((docType === 'Identity Proof' || docType === 'Borrower Signature') && cleanMime === 'text/plain') {
        res.json({
          valid: false,
          detectedDocumentType: 'Plain Text File',
          confidence: 'high',
          reason:
            docType === 'Identity Proof'
              ? 'Plain text files are not accepted for Aadhaar verification. Please upload an Aadhaar Card image (PNG/JPG) or PDF.'
              : 'Plain text files are not accepted for Borrower Signature. Please upload a signature image/PDF or draw your signature on the pad.',
        });
        return;
      }
      if (!path.basename(rawFilename).trim()) {
        res.status(400).json({ error: 'Document filename is required.' });
        return;
      }
      const fileBytes = Buffer.from(cleanBase64, 'base64');
      if (fileBytes.length === 0 || fileBytes.length > 2 * 1024 * 1024) {
        res.status(400).json({ error: 'Uploaded document must be between 1 byte and 2 MB.' });
        return;
      }

      try {
        const user = req.user!;
        const outcome = await verifyUploadedDocumentWithGemini({
          documentType: docType as
            | 'Identity Proof'
            | 'Income Proof'
            | 'Borrower Signature'
            | 'Supporting Document',
          mimeType: cleanMime,
          base64Data: cleanBase64,
          fileBytes,
        });
        let verificationToken: string | undefined;
        if (outcome.isValid) {
          const { contentHash } = computeIpfsCid(fileBytes);
          verificationToken = signVerifiedDocumentPayload(user.id, docType, contentHash);
        }
        res.json({
          valid: outcome.isValid,
          detectedDocumentType: outcome.detectedDocumentType,
          confidence: outcome.confidence,
          reason: outcome.reason,
          ...(verificationToken ? { verificationToken } : {}),
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Document verification failed.';
        const statusCode = message.includes('GEMINI_API_KEY') ? 503 : 502;
        res.status(statusCode).json({ error: message });
      }
    }
  );

  // Documents: Issue server-signed synthetic demo documents for hackathon quick-testing (Borrower ONLY)
  app.post(
    '/api/documents/demo-pack',
    requireAuth,
    requireRole('borrower'),
    (req: AuthenticatedRequest, res) => {
      const user = req.user!;
      const incomeNum = Number(req.body?.monthlyIncome ?? 85000);
      const safeIncome = Number.isFinite(incomeNum) && incomeNum > 0 ? incomeNum : 85000;
      const empRaw = typeof req.body?.employmentType === 'string' ? req.body.employmentType : 'salaried';
      const safeEmp = VALID_EMPLOYMENT.includes(empRaw as EmploymentType) ? empRaw : 'salaried';

      const idText = `FINCHAIN SYNTHETIC DEMO AADHAAR RECORD\nUIDAI Prototype Identity Proof (Demo Only)\nHolder Name: ${user.name}\nEmail: ${user.email}\nMasked Aadhaar: XXXX XXXX 4829\nStatus: Synthetic Hackathon Sample`;
      const incomeText = `FINCHAIN SYNTHETIC DEMO SALARY STATEMENT\nApplicant: ${user.name}\nDeclared Monthly Income: INR ${safeIncome}\nEmployment Type: ${safeEmp}\nDocument: Synthetic Salary Slip Summary`;
      const signatureText = `FINCHAIN SYNTHETIC DEMO BORROWER SIGNATURE\nSigner: ${user.name}\nSigned Timestamp: ${new Date().toISOString()}\nStatus: Synthetic Prototype Signature`;

      const demoSpecs: Array<{
        documentType: 'Identity Proof' | 'Income Proof' | 'Borrower Signature';
        filename: string;
        text: string;
        verifiedLabel: string;
      }> = [
        {
          documentType: 'Identity Proof',
          filename: 'demo_aadhaar_kyc.txt',
          text: idText,
          verifiedLabel: 'Demo Aadhaar Sample',
        },
        {
          documentType: 'Income Proof',
          filename: 'demo_salary_proof.txt',
          text: incomeText,
          verifiedLabel: 'Demo Salary Proof',
        },
        {
          documentType: 'Borrower Signature',
          filename: 'demo_borrower_signature.txt',
          text: signatureText,
          verifiedLabel: 'Demo Signature Sample',
        },
      ];

      const documents = demoSpecs.map((spec) => {
        const bytes = Buffer.from(spec.text, 'utf8');
        const base64Data = bytes.toString('base64');
        const { contentHash } = computeIpfsCid(bytes);
        const demoSignature = signDemoDocumentPayload(user.id, spec.documentType, contentHash);
        return {
          documentType: spec.documentType,
          filename: spec.filename,
          mimeType: 'text/plain',
          base64Data,
          sizeBytes: bytes.length,
          demoSignature,
          verifiedLabel: spec.verifiedLabel,
        };
      });

      res.json({ documents });
    }
  );

  // Loans: Apply (Borrower ONLY)
  app.post('/api/loans', requireAuth, requireRole('borrower'), async (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const {
      borrowerPhone,
      borrowerAddress,
      targetLenderId,
      monthlyIncome,
      existingMonthlyDebt = 0,
      employmentType,
      repaymentHistory,
      requestedAmount,
      tenureMonths,
      loanPurpose,
      uploadedDocuments,
    } = req.body ?? {};

    const parsedIncome = Number(monthlyIncome);
    const parsedDebt = Number(existingMonthlyDebt);
    const parsedAmount = Number(requestedAmount);
    const parsedTenure = Number(tenureMonths);

    if (typeof borrowerPhone !== 'string' || !isValidPhone(borrowerPhone)) {
      res.status(400).json({ error: 'Please provide a valid phone number (10–15 digits).' });
      return;
    }
    if (typeof borrowerAddress !== 'string' || borrowerAddress.trim().length < 8 || borrowerAddress.trim().length > 240) {
      res.status(400).json({ error: 'Please provide your residential address (8–240 characters).' });
      return;
    }
    let resolvedLender: PublicUser | null = null;
    if (typeof targetLenderId === 'string' && targetLenderId.trim().length > 0) {
      const candidate = db.findUserById(targetLenderId.trim());
      if (!candidate || candidate.role !== 'lender') {
        res.status(400).json({ error: 'Selected lender account does not exist.' });
        return;
      }
      resolvedLender = candidate;
    }
    if (!isPositiveFiniteNumber(parsedIncome) || parsedIncome < 5000) {
      res.status(400).json({ error: 'Monthly income must be at least ₹5,000.' });
      return;
    }
    if (typeof parsedDebt !== 'number' || !Number.isFinite(parsedDebt) || parsedDebt < 0) {
      res.status(400).json({ error: 'Existing monthly debt must be 0 or greater.' });
      return;
    }
    if (!VALID_EMPLOYMENT.includes(employmentType)) {
      res.status(400).json({ error: 'Invalid employment type.' });
      return;
    }
    if (!VALID_HISTORY.includes(repaymentHistory)) {
      res.status(400).json({ error: 'Invalid repayment history selection.' });
      return;
    }
    if (!isPositiveFiniteNumber(parsedAmount) || parsedAmount < 10000 || parsedAmount > 5000000) {
      res.status(400).json({ error: 'Requested amount must be between ₹10,000 and ₹50,00,000.' });
      return;
    }
    if (!Number.isInteger(parsedTenure) || parsedTenure < 3 || parsedTenure > 60) {
      res.status(400).json({ error: 'Loan tenure must be an integer between 3 and 60 months.' });
      return;
    }
    if (typeof loanPurpose !== 'string' || loanPurpose.trim().length < 3 || loanPurpose.trim().length > 140) {
      res.status(400).json({ error: 'Please specify a valid loan purpose (3–140 characters).' });
      return;
    }

    // Validate required and optional borrower supporting documents BEFORE creating the loan
    if (!Array.isArray(uploadedDocuments) || uploadedDocuments.length === 0) {
      res.status(400).json({
        error: 'Identity Proof (Aadhaar Card), Income Proof, and Borrower Signature are required to submit a loan application.',
      });
      return;
    }
    if (uploadedDocuments.length > 4) {
      res.status(400).json({ error: 'You may attach at most 4 supporting documents per application.' });
      return;
    }

    const preparedDocs: Array<{
      documentType: IpfsDocument['documentType'];
      filename: string;
      mimeType: string;
      base64Data: string;
      cid: string;
      contentHash: string;
      sizeBytes: number;
      content: string;
      verificationNote: string;
    }> = [];
    const seenDocTypes = new Set<string>();

    for (let i = 0; i < uploadedDocuments.length; i += 1) {
      const item = uploadedDocuments[i] as Record<string, unknown>;
      if (!item || typeof item !== 'object') {
        res.status(400).json({ error: 'Invalid document attachment payload.' });
        return;
      }
      const docType = typeof item.documentType === 'string' ? item.documentType : '';
      const rawFilename = typeof item.filename === 'string' ? item.filename : '';
      const mimeType = typeof item.mimeType === 'string' ? item.mimeType : '';
      const base64Data = typeof item.base64Data === 'string' ? item.base64Data : '';

      if (!ALLOWED_UPLOAD_DOC_TYPES.has(docType)) {
        res.status(400).json({ error: 'Invalid supporting document category.' });
        return;
      }
      if (seenDocTypes.has(docType)) {
        res.status(400).json({ error: `Duplicate document category provided: ${docType}.` });
        return;
      }
      seenDocTypes.add(docType);

      if (!ALLOWED_UPLOAD_MIME_TYPES.has(mimeType)) {
        res.status(400).json({
          error: `Unsupported file type (${mimeType || 'unknown'}). Allowed: PDF, PNG, JPG, TXT.`,
        });
        return;
      }
      const safeFilename = path.basename(rawFilename).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
      if (!safeFilename) {
        res.status(400).json({ error: 'Document filename is required.' });
        return;
      }
      const fileBytes = Buffer.from(base64Data, 'base64');
      if (fileBytes.length === 0 || fileBytes.length > 2 * 1024 * 1024) {
        res.status(400).json({ error: 'Each uploaded document must be between 1 byte and 2 MB.' });
        return;
      }

      const { cid, contentHash } = computeIpfsCid(fileBytes);
      const isSignedDemo = verifyDemoDocumentSignature(
        user.id,
        docType,
        contentHash,
        item.demoSignature
      );
      const isPreVerified = verifyVerifiedDocumentSignature(
        user.id,
        docType,
        contentHash,
        item.verificationToken
      );

      let verificationNote = 'Server-Signed Demo Sample';
      if (isPreVerified && !isSignedDemo) {
        verificationNote = 'AI Verified (Server-Signed Upload Token)';
      }
      if (!isSignedDemo && !isPreVerified) {
        if ((docType === 'Identity Proof' || docType === 'Borrower Signature') && mimeType === 'text/plain') {
          res.status(422).json({
            error:
              docType === 'Identity Proof'
                ? 'Identity Proof rejected: Plain text files are not accepted for Aadhaar verification. Upload a genuine Aadhaar Card image (PNG/JPG) or PDF.'
                : 'Borrower Signature rejected: Plain text files are not accepted for signature verification. Upload a signature image/PDF or draw on the pad.',
          });
          return;
        }
        let outcome: DocumentVerificationOutcome;
        try {
          outcome = await verifyUploadedDocumentWithGemini({
            documentType: docType as
              | 'Identity Proof'
              | 'Income Proof'
              | 'Borrower Signature'
              | 'Supporting Document',
            mimeType,
            base64Data,
            fileBytes,
          });
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Document verification failed.';
          const statusCode = message.includes('GEMINI_API_KEY') ? 503 : 502;
          res.status(statusCode).json({ error: message });
          return;
        }
        if (!outcome.isValid) {
          res.status(422).json({
            error: `${docType} rejected: ${outcome.reason} (Detected: ${outcome.detectedDocumentType})`,
          });
          return;
        }
        verificationNote = `AI Verified (${outcome.detectedDocumentType}, ${outcome.confidence} confidence)`;
      }

      const textPreview =
        mimeType === 'text/plain'
          ? fileBytes.toString('utf8')
          : `${docType}: ${safeFilename} (${mimeType}, ${fileBytes.length.toLocaleString('en-IN')} bytes)\nVerification: ${verificationNote}\nIPFS CIDv1: ${cid}\nSHA-256 Digest: ${contentHash}`;

      preparedDocs.push({
        documentType: docType as IpfsDocument['documentType'],
        filename: safeFilename,
        mimeType,
        base64Data,
        cid,
        contentHash,
        sizeBytes: fileBytes.length,
        content: textPreview,
        verificationNote,
      });
    }

    for (const reqDocType of REQUIRED_UPLOAD_DOC_TYPES) {
      if (!seenDocTypes.has(reqDocType)) {
        res.status(400).json({
          error: `Missing required document: ${reqDocType}. Please upload Aadhaar Card, Income Proof, and Borrower Signature.`,
        });
        return;
      }
    }

    // Keep borrower profile phone/address synced when supplied on application
    const updatedProfile = db.updateUserProfile(user.id, {
      phone: borrowerPhone.trim(),
      address: borrowerAddress.trim(),
    });

    const state = db.getSnapshot();
    const loanId = `LN${state.nextLoanNumericId++}`;
    const nowIso = new Date().toISOString();

    const validatedDocs: IpfsDocument[] = preparedDocs.map((doc, idx) => ({
      id: `DOC-${loanId}-KYC-${String(idx + 1).padStart(2, '0')}`,
      loanId,
      filename: doc.filename,
      documentType: doc.documentType,
      mimeType: doc.mimeType,
      base64Data: doc.base64Data,
      cid: doc.cid,
      contentHash: doc.contentHash,
      sizeBytes: doc.sizeBytes,
      uploadedAt: nowIso,
      uploadedBy: user.name,
      content: doc.content,
    }));

    const aiAssessment = evaluateCreditRisk({
      monthlyIncome: parsedIncome,
      existingMonthlyDebt: parsedDebt,
      requestedAmount: parsedAmount,
      tenureMonths: parsedTenure,
      employmentType,
      repaymentHistory,
    });

    const newLoan: Loan = {
      loanId,
      borrowerId: user.id,
      borrowerName: user.name,
      borrowerEmail: user.email,
      borrowerPhone: borrowerPhone.trim(),
      borrowerAddress: borrowerAddress.trim(),
      ...(resolvedLender
        ? { targetLenderId: resolvedLender.id, targetLenderName: resolvedLender.name }
        : {}),
      monthlyIncome: parsedIncome,
      existingMonthlyDebt: parsedDebt,
      employmentType,
      repaymentHistory,
      requestedAmount: parsedAmount,
      tenureMonths: parsedTenure,
      loanPurpose: loanPurpose.trim(),
      status: 'pending',
      createdAt: nowIso,
      updatedAt: nowIso,
      aiAssessment,
      installments: [],
      documents: validatedDocs,
    };

    state.loans.push(newLoan);
    db.save();

    db.appendEvent({
      loanId,
      eventType: 'APPLICATION_SUBMITTED',
      actorId: user.id,
      actorRole: 'borrower',
      actorName: user.name,
      payload: {
        requestedAmount: parsedAmount,
        tenureMonths: parsedTenure,
        monthlyIncome: parsedIncome,
        purpose: newLoan.loanPurpose,
        borrowerPhone: newLoan.borrowerPhone,
        borrowerAddress: newLoan.borrowerAddress,
        ...(resolvedLender ? { targetLenderName: resolvedLender.name } : {}),
        attachedDocumentCount: validatedDocs.length,
      },
    });

    if (validatedDocs.length > 0) {
      db.appendEvent({
        loanId,
        eventType: 'BORROWER_DOCUMENTS_PINNED',
        actorId: user.id,
        actorRole: 'borrower',
        actorName: user.name,
        payload: {
          documents: validatedDocs.map((d) => ({
            documentType: d.documentType,
            filename: d.filename,
            cid: d.cid,
            contentHash: d.contentHash,
          })),
        },
      });
    }

    db.appendEvent({
      loanId,
      eventType: 'AI_ASSESSMENT_COMPLETED',
      actorId: 'ml_engine',
      actorRole: 'system',
      actorName: 'FinChain Risk Engine',
      payload: {
        riskScore: aiAssessment.riskScore,
        riskCategory: aiAssessment.riskCategory,
        defaultProbability: aiAssessment.defaultProbability,
        algorithm: aiAssessment.modelMetadata.algorithm,
      },
    });

    db.addNotification({
      userId: user.id,
      loanId,
      title: `Application ${loanId} Submitted`,
      message: `AI Risk Score: ${aiAssessment.riskScore}/100 (${aiAssessment.riskCategory} Risk). Pending lender review.`,
      type: 'info',
    });

    const targetLenders = resolvedLender
      ? [resolvedLender]
      : state.users.filter((u) => u.role === 'lender');

    targetLenders.forEach((lender) => {
      db.addNotification({
        userId: lender.id,
        loanId,
        title: `New Application ${loanId}`,
        message: `${user.name} requested ₹${parsedAmount.toLocaleString('en-IN')} (${aiAssessment.riskCategory} Risk).`,
        type: 'info',
      });
    });

    const events = state.loanEvents.filter((e) => e.loanId === loanId);
    res.status(201).json({ loan: newLoan, events, user: updatedProfile ?? user });
  });

  // Loans: Approve or Reject (Lender ONLY — Smart Contract enforced)
  app.post(
    '/api/loans/:loanId/decision',
    requireAuth,
    requireRole('lender'),
    (req: AuthenticatedRequest, res) => {
      const user = req.user!;
      const state = db.getSnapshot();
      const loan = state.loans.find((l) => l.loanId === req.params.loanId);
      if (!loan) {
        res.status(404).json({ error: 'Loan not found.' });
        return;
      }

      if (loan.targetLenderId && loan.targetLenderId !== user.id) {
        res.status(403).json({
          error: `Access denied: loan ${loan.loanId} was submitted specifically to ${loan.targetLenderName ?? 'another lender'}.`,
        });
        return;
      }

      // Smart contract invariant: prevent double decision
      if (loan.status !== 'pending' && loan.status !== 'under_review') {
        res.status(409).json({
          error: `Smart contract revert: loan ${loan.loanId} is already in status '${loan.status}' and cannot be decided twice.`,
        });
        return;
      }

      const { decision, approvedAmount, interestRate, tenureMonths, reason } = req.body ?? {};
      if (decision !== 'approved' && decision !== 'rejected') {
        res.status(400).json({ error: "Decision must be 'approved' or 'rejected'." });
        return;
      }
      if (typeof reason !== 'string' || reason.trim().length < 5 || reason.trim().length > 300) {
        res.status(400).json({ error: 'Please provide a clear decision reason (5–300 characters).' });
        return;
      }

      const nowIso = new Date().toISOString();

      if (decision === 'rejected') {
        loan.status = 'rejected';
        loan.updatedAt = nowIso;
        loan.lenderDecision = {
          lenderId: user.id,
          lenderName: user.name,
          decision: 'rejected',
          approvedAmount: 0,
          interestRate: 0,
          tenureMonths: loan.tenureMonths,
          reason: reason.trim(),
          decidedAt: nowIso,
        };
        db.save();

        db.appendEvent({
          loanId: loan.loanId,
          eventType: 'LENDER_DECISION_RECORDED',
          actorId: user.id,
          actorRole: 'lender',
          actorName: user.name,
          payload: {
            decision: 'rejected',
            reason: reason.trim(),
          },
        });

        db.addNotification({
          userId: loan.borrowerId,
          loanId: loan.loanId,
          title: `Application ${loan.loanId} Declined`,
          message: `Lender reason: ${reason.trim()}`,
          type: 'error',
        });

        res.json({ loan });
        return;
      }

      // Approved path
      const parsedAmount = Number(approvedAmount ?? loan.requestedAmount);
      const parsedRate = Number(interestRate ?? loan.aiAssessment.suggestedInterestRate);
      const parsedTenure = Number(tenureMonths ?? loan.tenureMonths);

      if (!isPositiveFiniteNumber(parsedAmount) || parsedAmount > loan.requestedAmount * 1.25) {
        res.status(400).json({ error: 'Approved amount must be positive and within lending bounds.' });
        return;
      }
      if (!isPositiveFiniteNumber(parsedRate) || parsedRate < 4 || parsedRate > 36) {
        res.status(400).json({ error: 'Interest rate must be between 4% and 36% APR.' });
        return;
      }
      if (!Number.isInteger(parsedTenure) || parsedTenure < 3 || parsedTenure > 60) {
        res.status(400).json({ error: 'Approved tenure must be between 3 and 60 months.' });
        return;
      }

      const { installments, totalRepayable } = generateInstallmentSchedule(
        parsedAmount,
        parsedRate,
        parsedTenure,
        nowIso
      );

      loan.status = 'approved';
      loan.updatedAt = nowIso;
      loan.lenderDecision = {
        lenderId: user.id,
        lenderName: user.name,
        decision: 'approved',
        approvedAmount: parsedAmount,
        interestRate: parsedRate,
        tenureMonths: parsedTenure,
        reason: reason.trim(),
        decidedAt: nowIso,
      };
      loan.installments = installments;
      loan.smartContract = {
        contractAddress: CONTRACT_ADDRESS,
        network: NETWORK_NAME,
        chainId: CHAIN_ID,
        contractStatus: 'Approved',
        approvedAmount: parsedAmount,
        interestRate: parsedRate,
        tenureMonths: parsedTenure,
        totalRepayable,
        amountRepaid: 0,
        remainingBalance: totalRepayable,
        lastTxHash: '',
        blockNumber: state.nextBlockNumber,
      };

      const decisionEvent = db.appendEvent({
        loanId: loan.loanId,
        eventType: 'LENDER_DECISION_RECORDED',
        actorId: user.id,
        actorRole: 'lender',
        actorName: user.name,
        payload: {
          decision: 'approved',
          approvedAmount: parsedAmount,
          interestRate: parsedRate,
          tenureMonths: parsedTenure,
          reason: reason.trim(),
        },
      });

      const contractEvent = db.appendEvent({
        loanId: loan.loanId,
        eventType: 'SMART_CONTRACT_CREATED',
        actorId: user.id,
        actorRole: 'lender',
        actorName: user.name,
        payload: {
          contractAddress: CONTRACT_ADDRESS,
          method: 'approveLoan',
          approvedAmount: parsedAmount,
          totalRepayable,
        },
      });

      // Generate loan agreement & store on simulated IPFS with real SHA-256 CIDv1
      const agreementText = buildLoanAgreementText(loan);
      const { cid, contentHash } = computeIpfsCid(agreementText);
      const doc: IpfsDocument = {
        id: `DOC-${loan.loanId}-${String(loan.documents.length + 1).padStart(2, '0')}`,
        loanId: loan.loanId,
        filename: `${loan.loanId}_smart_loan_agreement.txt`,
        documentType: 'Loan Agreement',
        cid,
        contentHash,
        sizeBytes: Buffer.byteLength(agreementText, 'utf8'),
        uploadedAt: nowIso,
        uploadedBy: user.name,
        content: agreementText,
      };
      loan.documents.push(doc);

      const ipfsEvent = db.appendEvent({
        loanId: loan.loanId,
        eventType: 'AGREEMENT_STORED_IPFS',
        actorId: user.id,
        actorRole: 'lender',
        actorName: user.name,
        payload: {
          cid,
          contentHash,
          filename: doc.filename,
        },
      });

      loan.smartContract.lastTxHash = ipfsEvent.txHash || contractEvent.txHash || decisionEvent.txHash;
      loan.smartContract.blockNumber = ipfsEvent.blockNumber;
      db.save();

      db.addNotification({
        userId: loan.borrowerId,
        loanId: loan.loanId,
        title: `Loan ${loan.loanId} Approved`,
        message: `Approved for ₹${parsedAmount.toLocaleString('en-IN')} at ${parsedRate}% APR. Agreement anchored on IPFS (${cid.slice(0, 14)}…).`,
        type: 'success',
      });

      res.json({ loan });
    }
  );

  // Loans: Simulate Smart Contract Disbursement (Lender ONLY)
  app.post(
    '/api/loans/:loanId/disburse',
    requireAuth,
    requireRole('lender'),
    (req: AuthenticatedRequest, res) => {
      const user = req.user!;
      const state = db.getSnapshot();
      const loan = state.loans.find((l) => l.loanId === req.params.loanId);
      if (!loan) {
        res.status(404).json({ error: 'Loan not found.' });
        return;
      }
      if (loan.lenderDecision && loan.lenderDecision.lenderId !== user.id) {
        res.status(403).json({
          error: `Smart contract revert: only underwriting lender ${loan.lenderDecision.lenderName} may disburse ${loan.loanId}.`,
        });
        return;
      }
      if (loan.status !== 'approved' || !loan.smartContract) {
        res.status(409).json({
          error: `Smart contract revert: loan ${loan.loanId} must be in 'approved' state before disbursement.`,
        });
        return;
      }

      const nowIso = new Date().toISOString();
      loan.status = 'disbursed';
      loan.updatedAt = nowIso;
      loan.smartContract.contractStatus = 'Disbursed';

      const disburseEvent = db.appendEvent({
        loanId: loan.loanId,
        eventType: 'LOAN_DISBURSED',
        actorId: user.id,
        actorRole: 'lender',
        actorName: user.name,
        payload: {
          method: 'disburseLoan',
          disbursedAmount: loan.smartContract.approvedAmount,
          contractAddress: CONTRACT_ADDRESS,
        },
      });

      loan.smartContract.lastTxHash = disburseEvent.txHash;
      loan.smartContract.blockNumber = disburseEvent.blockNumber;
      db.save();

      db.addNotification({
        userId: loan.borrowerId,
        loanId: loan.loanId,
        title: `Funds Disbursed (Demo) for ${loan.loanId}`,
        message: `₹${loan.smartContract.approvedAmount.toLocaleString('en-IN')} simulated disbursement recorded on ${NETWORK_NAME}.`,
        type: 'success',
      });

      res.json({ loan, event: disburseEvent });
    }
  );

  // Loans: Make Demo Repayment (Borrower Owner ONLY)
  app.post(
    '/api/loans/:loanId/repay',
    requireAuth,
    requireRole('borrower'),
    (req: AuthenticatedRequest, res) => {
      const user = req.user!;
      const state = db.getSnapshot();
      const loan = state.loans.find((l) => l.loanId === req.params.loanId);
      if (!loan) {
        res.status(404).json({ error: 'Loan not found.' });
        return;
      }
      if (loan.borrowerId !== user.id) {
        res.status(403).json({ error: 'Smart contract revert: caller is not the borrower of this loan.' });
        return;
      }
      if ((loan.status !== 'disbursed' && loan.status !== 'repaying') || !loan.smartContract) {
        res.status(409).json({
          error: `Smart contract revert: loan ${loan.loanId} is '${loan.status}' and cannot accept repayments.`,
        });
        return;
      }

      const nextInstallment = loan.installments.find((inst) => inst.status !== 'paid');
      if (!nextInstallment || loan.smartContract.remainingBalance <= 0) {
        res.status(409).json({ error: 'Smart contract revert: loan is already fully repaid.' });
        return;
      }

      const rawMethod = typeof req.body?.paymentMethod === 'string' ? req.body.paymentMethod : 'wallet';
      if (!VALID_REPAYMENT_METHODS.has(rawMethod as RepaymentMethod)) {
        res.status(400).json({ error: 'Unsupported payment method selected.' });
        return;
      }
      const paymentMethod = rawMethod as RepaymentMethod;
      const isUpiPayment = paymentMethod !== 'wallet';
      const cleanedUpiId = typeof req.body?.upiId === 'string' ? req.body.upiId.trim().toLowerCase() : '';
      if (isUpiPayment && !UPI_ID_REGEX.test(cleanedUpiId)) {
        res.status(400).json({
          error: 'Please enter a valid UPI ID (for example, name@ybl or mobile@okaxis).',
        });
        return;
      }
      const upiRef = isUpiPayment
        ? `UPI${crypto.randomBytes(6).toString('hex').toUpperCase()}`
        : undefined;
      const paymentRailLabel =
        paymentMethod === 'upi_phonepe'
          ? 'PhonePe UPI'
          : paymentMethod === 'upi_gpay'
          ? 'Google Pay UPI'
          : paymentMethod === 'upi_id'
          ? 'UPI ID / QR'
          : 'Smart Contract Wallet';

      const requestedPay = req.body?.amount !== undefined ? Number(req.body.amount) : nextInstallment.amount;
      if (!isPositiveFiniteNumber(requestedPay)) {
        res.status(400).json({ error: 'Repayment amount must be a positive number.' });
        return;
      }
      if (requestedPay > loan.smartContract.remainingBalance) {
        res.status(400).json({
          error: `Smart contract revert: repayment ₹${requestedPay.toLocaleString('en-IN')} exceeds remaining balance ₹${loan.smartContract.remainingBalance.toLocaleString('en-IN')}.`,
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const paymentAmount = Math.min(requestedPay, nextInstallment.amount);

      // Update installment(s) cleanly
      let remainingToAllocate = requestedPay;
      const paidNumbers: number[] = [];
      for (const inst of loan.installments) {
        if (inst.status === 'paid' || remainingToAllocate <= 0) continue;
        if (remainingToAllocate >= inst.amount) {
          inst.status = 'paid';
          inst.paidAt = nowIso;
          inst.paymentMethod = paymentMethod;
          if (isUpiPayment) {
            inst.upiId = cleanedUpiId;
            inst.upiRef = upiRef;
          }
          paidNumbers.push(inst.installmentNumber);
          remainingToAllocate -= inst.amount;
        } else {
          // Partial or exact single installment
          inst.amount = Math.max(0, inst.amount - remainingToAllocate);
          remainingToAllocate = 0;
          break;
        }
      }

      loan.smartContract.amountRepaid += requestedPay;
      loan.smartContract.remainingBalance = Math.max(
        0,
        loan.smartContract.totalRepayable - loan.smartContract.amountRepaid
      );

      const isCompleted =
        loan.smartContract.remainingBalance === 0 ||
        loan.installments.every((inst) => inst.status === 'paid');

      if (isCompleted) {
        loan.smartContract.remainingBalance = 0;
        loan.status = 'completed';
        loan.smartContract.contractStatus = 'Completed';
      } else {
        loan.status = 'repaying';
        loan.smartContract.contractStatus = 'Repaying';
      }
      loan.updatedAt = nowIso;

      const repayEvent = db.appendEvent({
        loanId: loan.loanId,
        eventType: 'REPAYMENT_RECEIVED',
        actorId: user.id,
        actorRole: 'borrower',
        actorName: user.name,
        payload: {
          method: 'recordRepayment',
          paymentRail: paymentRailLabel,
          ...(isUpiPayment ? { upiId: cleanedUpiId, upiReference: upiRef } : {}),
          amount: requestedPay,
          installmentsSettled: paidNumbers.length > 0 ? paidNumbers : [nextInstallment.installmentNumber],
          remainingBalance: loan.smartContract.remainingBalance,
        },
      });

      loan.installments.forEach((inst) => {
        if (paidNumbers.includes(inst.installmentNumber) && !inst.txHash) {
          inst.txHash = repayEvent.txHash;
        }
      });

      let completionEvent = null;
      if (isCompleted) {
        completionEvent = db.appendEvent({
          loanId: loan.loanId,
          eventType: 'LOAN_COMPLETED',
          actorId: user.id,
          actorRole: 'borrower',
          actorName: user.name,
          payload: {
            totalRepaid: loan.smartContract.amountRepaid,
            finalPaymentAmount: paymentAmount,
          },
        });
      }

      loan.smartContract.lastTxHash = (completionEvent ?? repayEvent).txHash;
      loan.smartContract.blockNumber = (completionEvent ?? repayEvent).blockNumber;
      db.save();

      db.addNotification({
        userId: user.id,
        loanId: loan.loanId,
        title: isCompleted ? `Loan ${loan.loanId} Completed` : `Repayment Recorded for ${loan.loanId}`,
        message: isCompleted
          ? `Full balance settled via ${paymentRailLabel}. Smart contract transitioned to Completed.`
          : `Demo repayment of ₹${requestedPay.toLocaleString('en-IN')} via ${paymentRailLabel}${
              upiRef ? ` (${upiRef})` : ''
            } confirmed. Remaining balance: ₹${loan.smartContract.remainingBalance.toLocaleString('en-IN')}.`,
        type: 'success',
      });

      res.json({ loan, event: repayEvent, upiRef });
    }
  );

  // Verify Blockchain & IPFS chain for a loan (RBAC + per-lender checked)
  app.get('/api/loans/:loanId/verify', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const state = db.getSnapshot();
    const loan = state.loans.find((l) => l.loanId === req.params.loanId);
    if (!loan) {
      res.status(404).json({ error: 'Loan not found.' });
      return;
    }
    if (!isLoanVisibleToUser(loan, user)) {
      res.status(403).json({
        error:
          user.role === 'borrower'
            ? 'Borrowers may only verify their own loan records.'
            : 'Access denied: this loan belongs to another lender portfolio.',
      });
      return;
    }
    const events = state.loanEvents.filter((e) => e.loanId === loan.loanId);
    const verification = verifyLoanLedgerChain(loan.loanId, events, loan.documents);
    res.json({ verification });
  });

  // Retrieve IPFS document by CID & verify integrity
  app.get('/api/ipfs/:cid', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const state = db.getSnapshot();
    let matchedDoc: IpfsDocument | null = null;
    let ownerLoan: Loan | null = null;

    for (const loan of state.loans) {
      const doc = loan.documents.find((d) => d.cid === req.params.cid);
      if (doc) {
        matchedDoc = doc;
        ownerLoan = loan;
        break;
      }
    }

    if (!matchedDoc || !ownerLoan) {
      res.status(404).json({ error: 'Document CID not found in decentralized storage.' });
      return;
    }
    if (!isLoanVisibleToUser(ownerLoan, user)) {
      res.status(403).json({ error: 'Access denied to this loan agreement.' });
      return;
    }

    const rawBytes = matchedDoc.base64Data
      ? Buffer.from(matchedDoc.base64Data, 'base64')
      : Buffer.from(matchedDoc.content, 'utf8');
    const { cid: recalculatedCid, contentHash: recalculatedHash } = computeIpfsCid(rawBytes);
    res.json({
      document: matchedDoc,
      verification: {
        recalculatedCid,
        recalculatedHash,
        isValid: recalculatedCid === matchedDoc.cid && recalculatedHash === matchedDoc.contentHash,
      },
    });
  });

  // List blockchain events (RBAC + per-lender scoped)
  app.get('/api/events', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const state = db.getSnapshot();
    const allowedLoanIds = new Set(
      state.loans.filter((l) => isLoanVisibleToUser(l, user)).map((l) => l.loanId)
    );
    const events = state.loanEvents
      .filter((e) => allowedLoanIds.has(e.loanId))
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    res.json({ events });
  });

  // Notifications
  app.get('/api/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const state = db.getSnapshot();
    const items = state.notifications.filter((n) => n.userId === user.id);
    res.json({ notifications: items });
  });

  app.post('/api/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const state = db.getSnapshot();
    const item = state.notifications.find((n) => n.id === req.params.id && n.userId === user.id);
    if (item) {
      item.read = true;
      db.save();
    }
    res.json({ ok: true });
  });

  // Auditor ONLY: Audit Overview
  app.get('/api/audit/overview', requireAuth, requireRole('auditor'), (_req, res) => {
    const state = db.getSnapshot();
    const verifications = state.loans.map((loan) => {
      const events = state.loanEvents.filter((e) => e.loanId === loan.loanId);
      return verifyLoanLedgerChain(loan.loanId, events, loan.documents);
    });

    const totalDocuments = state.loans.reduce((sum, l) => sum + l.documents.length, 0);
    const validLoans = verifications.filter((v) => v.overallStatus === 'VALID').length;
    const tamperedLoans = verifications.filter((v) => v.overallStatus === 'TAMPERED').length;

    res.json({
      totalLoanRecords: state.loans.length,
      totalRecordedEvents: state.loanEvents.length,
      verifiedRecords: validLoans,
      failedVerificationChecks: tamperedLoans,
      documentReferences: totalDocuments,
      tamperedLoanIds: Object.keys(state.tamperSnapshots),
      verifications,
    });
  });

  // Auditor ONLY: Audit Reports
  app.get('/api/audit/reports', requireAuth, requireRole('auditor'), (_req, res) => {
    const state = db.getSnapshot();
    const sorted = [...state.auditReports].sort(
      (a, b) => new Date(b.generatedAt).getTime() - new Date(a.generatedAt).getTime()
    );
    res.json({ reports: sorted });
  });

  app.post('/api/audit/reports', requireAuth, requireRole('auditor'), (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const { loanId } = req.body ?? {};
    const state = db.getSnapshot();
    const loan = state.loans.find((l) => l.loanId === loanId);
    if (!loan) {
      res.status(404).json({ error: 'Loan not found.' });
      return;
    }
    const events = state.loanEvents.filter((e) => e.loanId === loan.loanId);
    const verification = verifyLoanLedgerChain(loan.loanId, events, loan.documents);
    const inconsistencies: string[] = [];
    if (verification.overallStatus === 'TAMPERED' && verification.tamperedReason) {
      inconsistencies.push(verification.tamperedReason);
    }

    const report: AuditReport = {
      reportId: `AUD-${new Date().getFullYear()}-${String(state.auditReports.length + 1).padStart(3, '0')}`,
      loanId: loan.loanId,
      auditorId: user.id,
      auditorName: user.name,
      generatedAt: new Date().toISOString(),
      overallStatus: verification.overallStatus,
      totalEventsChecked: verification.totalEvents,
      documentsVerified: verification.documents.filter((d) => d.isValid).length,
      inconsistencies,
      summary:
        verification.overallStatus === 'VALID'
          ? `Verified ${verification.totalEvents} hash-linked events and ${verification.documents.length} IPFS document reference(s) for ${loan.loanId} with zero discrepancies.`
          : `Integrity alert on ${loan.loanId}: ${verification.tamperedReason}`,
    };

    state.auditReports.unshift(report);
    db.save();
    res.status(201).json({ report, verification });
  });

  // Auditor ONLY: Controlled Tamper Demonstration & Restore
  app.post(
    '/api/audit/simulate-tamper',
    requireAuth,
    requireRole('auditor'),
    (req: AuthenticatedRequest, res) => {
      const { loanId } = req.body ?? {};
      const state = db.getSnapshot();
      const loanEvents = state.loanEvents
        .filter((e) => e.loanId === loanId)
        .sort((a, b) => a.sequence - b.sequence);

      if (loanEvents.length === 0) {
        res.status(404).json({ error: 'No ledger events found for this loan.' });
        return;
      }

      if (!state.tamperSnapshots[loanId]) {
        state.tamperSnapshots[loanId] = JSON.parse(JSON.stringify(loanEvents));
      }

      // Mutate the first event payload without updating its hash -> triggers SHA-256 mismatch
      const target = loanEvents[0];
      target.payload = {
        ...target.payload,
        tamperedNotice: 'Simulated unauthorized amount alteration (+₹50,000)',
      };
      db.save();

      const loan = state.loans.find((l) => l.loanId === loanId)!;
      const verification = verifyLoanLedgerChain(loanId, loanEvents, loan.documents);
      res.json({ verification });
    }
  );

  app.post(
    '/api/audit/restore-chain',
    requireAuth,
    requireRole('auditor'),
    (req: AuthenticatedRequest, res) => {
      const { loanId } = req.body ?? {};
      const state = db.getSnapshot();
      const snapshot = state.tamperSnapshots[loanId];
      if (!snapshot) {
        res.status(400).json({ error: 'No tampered snapshot exists for this loan.' });
        return;
      }

      state.loanEvents = state.loanEvents.filter((e) => e.loanId !== loanId).concat(snapshot);
      delete state.tamperSnapshots[loanId];
      db.save();

      const loan = state.loans.find((l) => l.loanId === loanId)!;
      const events = state.loanEvents.filter((e) => e.loanId === loanId);
      const verification = verifyLoanLedgerChain(loanId, events, loan.documents);
      res.json({ verification });
    }
  );

  // Vite dev middleware or static production build
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FinChain Forge server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start FinChain Forge server:', err);
  process.exit(1);
});
