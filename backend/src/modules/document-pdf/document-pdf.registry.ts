import { type DocumentType } from '@/modules/signature/document-signature.schema';
import { bulletinPdfStrategy } from './strategies/bulletin.pdf-strategy';
import { DocumentPdfStrategy } from '@/modules/document-pdf/document-pdf.schema';

type PdfStrategyRegistry = {
  [K in DocumentType]: DocumentPdfStrategy<K>;
};

const registry: PdfStrategyRegistry = {
  bulletin: bulletinPdfStrategy,
};

export function getPdfStrategy<T extends DocumentType>(documentType: T): DocumentPdfStrategy<T> {
  return registry[documentType];
}
