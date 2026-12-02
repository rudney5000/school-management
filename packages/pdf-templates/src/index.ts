export * from './components/SignatureBlock';
export * from './documents/BulletinDocument';
export * from './documents/EnrollmentDocument';
export * from './documents/CertificateDocument';
export * from './documents/TeacherContractDocument';
export * from './documents/PaymentReceiptDocument';
export * from './i18n/labels';
export * from './documents/GradeSheetDocument';
// The renderer of the same copy as the documents' fonts (two copies would not share them).
export { renderToBuffer } from '@react-pdf/renderer';
