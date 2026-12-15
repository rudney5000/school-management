import {
  type DocumentType,
  DocumentSignatureStrategy,
} from '@/modules/signature/document-signature.schema';
import { bulletinSignatureStrategy } from '@/modules/signature/strategies/bulletin.strategy';

type StrategyRegistry = {
  [K in DocumentType]: DocumentSignatureStrategy<K>;
};

const signatureStrategyRegistry: StrategyRegistry = {
  bulletin: bulletinSignatureStrategy,
};

export function getSignatureStrategy<T extends DocumentType>(
  documentType: T,
): DocumentSignatureStrategy<T> {
  return signatureStrategyRegistry[documentType];
}
