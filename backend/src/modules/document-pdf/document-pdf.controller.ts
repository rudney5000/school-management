import type { Request, Response } from 'express';
import { AppError } from '@/shared/errors/app-error';
import { asyncHandler } from '@/shared/utils/async-handler';
import type {
  BulletinPdfQueryDto,
  EnrollmentPdfQueryDto,
  CertificatePdfQueryDto,
  TeacherContractPdfQueryDto,
  PaymentReceiptPdfQueryDto,
} from '@/modules/document-pdf/document-pdf.schema';
import { DocumentPdfService } from '@/modules/document-pdf/document-pdf.service';

function sendPdf(res: Response, buffer: Buffer, filename: string) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(buffer);
}

export class DocumentPdfController {
  private readonly service = new DocumentPdfService();

  getBulletinPdf = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const { locale, preview: _preview, ...params } = req.query as unknown as BulletinPdfQueryDto;
    // A period still open has no official report card (ADR-010 D5): the school's staff
    // may check where the grades stand, families wait for the closing.
    if (await this.service.isAwaitingClosure('bulletin', params)) {
      if (req.user!.role === 'student' || req.user!.role === 'parent') {
        throw new AppError(
          'PERIOD_OPEN',
          'The report card will be available once the school has closed the period',
          409,
        );
      }
      const provisional = await this.service.generateProvisional('bulletin', params, locale);
      sendPdf(res, provisional, 'bulletin-provisoire.pdf');
      return;
    }
    const buffer = await this.service.generate('bulletin', params, locale);
    sendPdf(res, buffer, 'bulletin.pdf');
  });

  getEnrollmentPdf = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const { locale, preview, ...params } = req.query as unknown as EnrollmentPdfQueryDto;
    const buffer = await this.service.generate('enrollment', params, locale, preview);
    sendPdf(res, buffer, 'enrollment.pdf');
  });

  getCertificatePdf = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const { locale, ...params } = req.query as unknown as CertificatePdfQueryDto;
    const buffer = await this.service.generate('certificate', params, locale);
    sendPdf(res, buffer, 'certificate.pdf');
  });

  getTeacherContractPdf = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const { locale, preview, ...params } = req.query as unknown as TeacherContractPdfQueryDto;
    const buffer = await this.service.generate('teacher_contract', params, locale, preview);
    sendPdf(res, buffer, 'teacher-contract.pdf');
  });

  getPaymentReceiptPdf = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const { locale, preview, ...params } = req.query as unknown as PaymentReceiptPdfQueryDto;
    const buffer = await this.service.generate('payment_receipt', params, locale, preview);
    sendPdf(res, buffer, 'recu-paiement.pdf');
  });
}
