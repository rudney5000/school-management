import { ApiWrapper } from '@shared/api/ApiWrapper';
import { baseApi } from '@shared/api/instance';
import type {
  AddFeeItemDto,
  ClassFees,
  CollectedPayment,
  CollectPaymentDto,
  FeeItem,
  StudentAccount,
  StudentHit,
} from '@entities/fee/model/types';

const id = (value: string) => encodeURIComponent(value);

export class FeeApi extends ApiWrapper {
  constructor() {
    super(baseApi);
  }

  /** A class with what each student owes: for one month (`YYYY-MM`), or the whole year. */
  classFees(classId: string, month?: string, currencyId?: string) {
    return this.handleRequest<ClassFees>(
      this._baseApi.get(`/fees/classes/${id(classId)}`, {
        ...(month && { month }),
        ...(currencyId && { currencyId }),
      }),
    );
  }

  searchStudents(query: string) {
    return this.handleRequest<StudentHit[]>(this._baseApi.get('/fees/search', { q: query }));
  }

  addItem(classId: string, dto: AddFeeItemDto) {
    return this.handleRequest<FeeItem>(
      this._baseApi.post(`/fees/classes/${id(classId)}/items`, dto),
    );
  }

  removeItem(itemId: string) {
    return this.handleRequest<void>(this._baseApi.delete(`/fees/items/${id(itemId)}`));
  }

  /** A student's account, read in one currency: the school's own, or the one named. */
  account(studentId: string, currencyId?: string) {
    return this.handleRequest<StudentAccount>(
      this._baseApi.get(`/fees/students/${id(studentId)}`, currencyId ? { currencyId } : undefined),
    );
  }

  collect(studentId: string, dto: CollectPaymentDto) {
    return this.handleRequest<CollectedPayment>(
      this._baseApi.post(`/fees/students/${id(studentId)}/payments`, dto),
    );
  }

  /** Cancels a receipt: every month it paid stops counting. */
  cancelPayment(receiptId: string) {
    return this.handleRequest<void>(this._baseApi.post(`/fees/payments/${id(receiptId)}/cancel`));
  }
}

export const feeApi = new FeeApi();
