import { ApiWrapper } from '@shared/api/ApiWrapper';
import { baseApi } from '@shared/api/instance';
import type { Capabilities } from '@entities/capabilities/model/types';

export class CapabilitiesApi extends ApiWrapper {
  constructor() {
    super(baseApi);
  }

  get() {
    return this.handleRequest<Capabilities>(
      this._baseApi.get('/capabilities'),
      (raw) => raw as Capabilities,
    );
  }
}

export const capabilitiesApi = new CapabilitiesApi();
