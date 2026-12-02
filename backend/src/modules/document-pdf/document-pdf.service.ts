import QRCode from 'qrcode';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { users, workers } from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';
import {
  type DocumentType,
  DocumentParamsMap,
} from '@/modules/signature/document-signature.schema';
import { DocumentSignaturesService } from '@/modules/signature/document-signature.service';
import { getPdfStrategy } from '@/modules/document-pdf/document-pdf.registry';
import { PdfLocale, renderToBuffer } from '@school-hub/pdf-templates';
import { getAttachmentUrl } from '@/config/storage';

const APP_BASE_URL =
  process.env.APP_BASE_URL ?? 'https://school-management-frontend-beta-nine.vercel.app';

export class DocumentPdfService {
  private readonly signatures = new DocumentSignaturesService();

  /** Whether the document is of a period still open, so it cannot be official yet. */
  async isAwaitingClosure<T extends DocumentType>(
    documentType: T,
    params: DocumentParamsMap[T],
  ): Promise<boolean> {
    return (await this.signatures.getStatus(documentType, params)).awaitingClosure;
  }

  /** The document as it stands, marked as provisional: no signature, no QR code. */
  async generateProvisional<T extends DocumentType>(
    documentType: T,
    params: DocumentParamsMap[T],
    locale: PdfLocale,
  ): Promise<Buffer> {
    const element = await getPdfStrategy(documentType).buildDocument(params, locale, {
      locale,
      signerName: '',
      signerRole: '',
      signedAt: null,
      verificationQrDataUrl: null,
      signatureImageUrl: null,
      isStale: false,
      provisional: true,
    });
    return renderToBuffer(element);
  }

  async generate<T extends DocumentType>(
    documentType: T,
    params: DocumentParamsMap[T],
    locale: PdfLocale,
    preview = false,
  ): Promise<Buffer> {
    const status = await this.signatures.getStatus(documentType, params);

    if (status.awaitingClosure) {
      throw new AppError(
        'PERIOD_OPEN',
        "La période n'est pas clôturée : le bulletin officiel n'existe qu'après la clôture",
        409,
      );
    }

    if (!preview) {
      if (!status.isSigned) {
        throw new AppError('NOT_SIGNED', 'Ce document doit être signé avant téléchargement', 422);
      }
      if (status.isStale) {
        throw new AppError('SIGNATURE_STALE', 'Le contenu a changé depuis la signature', 409);
      }
    }

    const strategy = getPdfStrategy(documentType);

    if (preview && !status.isSigned) {
      const element = await strategy.buildDocument(params, locale, {
        locale,
        signerName: 'À valider',
        signerRole: '',
        signedAt: null,
        verificationQrDataUrl: null,
        signatureImageUrl: null,
        isStale: true,
      });
      return renderToBuffer(element);
    }

    const [signer] = await db
      .select({
        role: users.role,
        email: users.email,
        username: users.username,
        workerFirstName: workers.firstName,
        workerLastName: workers.lastName,
        workerJobTitle: workers.jobTitle,
        signatureImageKey: workers.signatureImageKey,
      })
      .from(users)
      .leftJoin(workers, eq(users.workerId, workers.id))
      .where(eq(users.id, status.signature!.signedByUserId));

    if (!signer) {
      throw new AppError('NOT_FOUND', 'Utilisateur signataire introuvable', 404);
    }

    const signerName =
      signer.workerFirstName && signer.workerLastName
        ? `${signer.workerFirstName} ${signer.workerLastName}`
        : (signer.email ?? signer.username ?? 'Utilisateur inconnu');

    const signerRoleLabel = signer.workerJobTitle ?? signer.role;

    const verificationQrDataUrl = await QRCode.toDataURL(
      `${APP_BASE_URL}/verify/${status.signature!.id}`,
      { margin: 0, width: 160 },
    );

    const signatureImageUrl = signer.signatureImageKey
      ? await getAttachmentUrl(signer.signatureImageKey)
      : null;

    const element = await strategy.buildDocument(params, locale, {
      locale,
      signerName,
      signerRole: signerRoleLabel,
      signedAt: status.signature!.signedAt.toLocaleString(locale),
      verificationQrDataUrl,
      signatureImageUrl,
      isStale: preview ? true : false,
    });

    return renderToBuffer(element);
  }
}
