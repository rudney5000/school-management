import { ApiWrapper } from '@shared/api/ApiWrapper';
import { baseApi } from '@shared/api/instance';
import type { CreateExpenseDto, Expense, Journal } from '@entities/cash/model/types';

const id = (value: string) => encodeURIComponent(value);

export class CashApi extends ApiWrapper {
  constructor() {
    super(baseApi);
  }

  journal(from: string, to: string, currencyId?: string) {
    return this.handleRequest<Journal>(
      this._baseApi.get('/cash/journal', { from, to, ...(currencyId && { currencyId }) }),
    );
  }

  expenses(from: string, to: string, currencyId?: string) {
    return this.handleRequest<Expense[]>(
      this._baseApi.get('/cash/expenses', { from, to, ...(currencyId && { currencyId }) }),
    );
  }

  createExpense(dto: CreateExpenseDto) {
    return this.handleRequest<Expense>(this._baseApi.post('/cash/expenses', dto));
  }

  /** An expense is never deleted: it is voided with a reason, and the line stays. */
  voidExpense(expenseId: string, reason: string) {
    return this.handleRequest<Expense>(
      this._baseApi.post(`/cash/expenses/${id(expenseId)}/void`, { reason }),
    );
  }

  /** The journal and the expenses of a period as a spreadsheet, headed in the language given. */
  async journalSheet(from: string, to: string, locale: string, currencyId?: string): Promise<Blob> {
    const response = await this._baseApi.axiosInstance.get('/cash/journal/export', {
      params: { from, to, locale, ...(currencyId && { currencyId }) },
      responseType: 'blob',
    });
    return response.data as Blob;
  }
}

export const cashApi = new CashApi();
