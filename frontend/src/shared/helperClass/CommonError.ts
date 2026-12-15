import { friendlyErrorMessage } from '@shared/lib/errors/friendlyError';
import type { ApiErrorShape } from '@shared/helperClass/ApiErrorShape';

export class CommonError {
  private readonly _data: unknown;

  constructor(data: unknown) {
    this._data = data;
  }

  public get data(): unknown {
    return this._data;
  }

  private get errorShape(): ApiErrorShape {
    if (this._data && typeof this._data === 'object') {
      return this._data as ApiErrorShape;
    }
    return {};
  }

  /**
   * What to tell the person, in their language and in plain words. The server's own
   * sentence (`RawMessage`) is written for developers and is never shown as is.
   */
  public get Message(): string {
    const response = this.errorShape.response;
    return friendlyErrorMessage(this.Code, response?.status, !!response);
  }

  /** The server's own sentence, for a log: not for the screen. */
  public get RawMessage(): string {
    return (
      this.errorShape.response?.data?.error?.message ??
      (this._data instanceof Error ? this._data.message : 'An unexpected error occurred')
    );
  }

  public get Code(): string {
    return this.errorShape.response?.data?.error?.code ?? 'UNKNOWN_ERROR';
  }

  public get StatusCode(): number {
    return this.errorShape.response?.status ?? 500;
  }
}
