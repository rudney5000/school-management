import { BaseApi } from './BaseApi';
import { apiBaseUrl } from '@shared/config/server';

// The cloud, or the school's server chosen on this workstation (ADR-013 D5).
export const baseApi = new BaseApi(apiBaseUrl());

export { BaseApi };
