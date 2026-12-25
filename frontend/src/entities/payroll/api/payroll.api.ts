import { ApiWrapper } from '@shared/api/ApiWrapper';
import { baseApi } from '@shared/api/instance';
import type {
  PayPayrollDto,
  Payroll,
  PayrollLine,
  UpdatePayrollDto,
} from '@entities/payroll/model/types';

const id = (value: string) => encodeURIComponent(value);

export class PayrollApi extends ApiWrapper {
  constructor() {
    super(baseApi);
  }

  month(month: string, currencyId?: string) {
    return this.handleRequest<Payroll>(
      this._baseApi.get('/payroll', { month, ...(currencyId && { currencyId }) }),
    );
  }

  /** Writes a line for each person who has none yet; the ones who have one are left alone. */
  open(month: string) {
    return this.handleRequest<{ created: number }>(
      this._baseApi.post('/payroll/generate', { month }),
    );
  }

  update(lineId: string, dto: UpdatePayrollDto) {
    return this.handleRequest<PayrollLine>(this._baseApi.patch(`/payroll/${id(lineId)}`, dto));
  }

  /** Pays a line: the salary is also written among the expenses of the cash. */
  pay(lineId: string, dto: PayPayrollDto) {
    return this.handleRequest<PayrollLine>(this._baseApi.post(`/payroll/${id(lineId)}/pay`, dto));
  }

  cancel(lineId: string, reason: string) {
    return this.handleRequest<PayrollLine>(
      this._baseApi.post(`/payroll/${id(lineId)}/cancel`, { reason }),
    );
  }
}

export const payrollApi = new PayrollApi();
