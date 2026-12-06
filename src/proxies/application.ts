import { z } from 'zod';
import type { LocalApi } from '../common/ports.ts';
import { NotFoundError } from '../common/errors.ts';
import {
  proxyChangesSchema,
  proxyCheckSchema,
  proxyDraftSchema,
  proxyImportSchema,
  proxySchema,
  proxySessionRequestSchema,
  proxySurveyRequestSchema,
} from './domain.ts';
import type {
  Proxy,
  ProxyChanges,
  ProxyCheck,
  ProxyDraft,
  ProxySessionRequest,
  ProxySurveyRequest,
} from './domain.ts';

const path = (id: string, tail = ''): string => `/v1/proxies/${encodeURIComponent(id)}${tail}`;
export class Proxies {
  constructor(private readonly api: LocalApi) {}
  /** Bounded provider traffic: obtain approval first; reuse request_id when retrying a launch. */
  async surveyStart(request: ProxySurveyRequest): Promise<Record<string, unknown>> {
    return this.api.call('POST', '/v1/proxies/surveys', {
      body: proxySurveyRequestSchema.parse(request),
    });
  }
  async surveys(): Promise<Record<string, unknown>> {
    return this.api.call('GET', '/v1/proxies/surveys');
  }
  async surveyGet(runId: string): Promise<Record<string, unknown>> {
    return this.api.call('GET', path('surveys', `/${encodeURIComponent(runId)}`));
  }
  async surveyCancel(runId: string): Promise<Record<string, unknown>> {
    return this.api.call('POST', path('surveys', `/${encodeURIComponent(runId)}/cancel`));
  }
  async surveyExport(
    runId: string,
    format: 'json' | 'csv' = 'json',
  ): Promise<Record<string, unknown>> {
    return this.api.call('GET', path('surveys', `/${encodeURIComponent(runId)}/export/${format}`));
  }
  async list(): Promise<Proxy[]> {
    return z.array(proxySchema).parse((await this.api.call('GET', '/v1/proxies'))['proxies']);
  }
  async get(id: string): Promise<Proxy> {
    return proxySchema.parse((await this.api.call('GET', path(id)))['proxy']);
  }
  async find(name: string): Promise<Proxy> {
    const found = (await this.list()).filter((p) => p.name === name);
    const first = found[0];
    if (!first || found.length !== 1)
      throw new NotFoundError(`${found.length} proxies are named ${JSON.stringify(name)}`);
    return first;
  }
  async create(draft: ProxyDraft): Promise<Proxy> {
    const body = proxyDraftSchema.parse(draft);
    return proxySchema.parse((await this.api.call('POST', '/v1/proxies', { body }))['proxy']);
  }
  async update(id: string, changes: ProxyChanges): Promise<Proxy> {
    const body = proxyChangesSchema.parse(changes);
    return proxySchema.parse((await this.api.call('PATCH', path(id), { body }))['proxy']);
  }
  async delete(id: string): Promise<void> {
    await this.api.call('DELETE', path(id));
  }
  async check(id: string): Promise<ProxyCheck> {
    return proxyCheckSchema.parse((await this.api.call('POST', path(id, '/check')))['check']);
  }
  /** Low-level lifecycle; reuse operation_id on retries and do not log the returned session ID. */
  async session(id: string, request: ProxySessionRequest): Promise<Record<string, unknown>> {
    const { action, ...body } = proxySessionRequestSchema.parse(request);
    return this.api.call('POST', path(id, `/sessions/${action}`), { body, timeoutMs: 600_000 });
  }
  async checkDraft(draft: ProxyDraft): Promise<ProxyCheck> {
    const body = proxyDraftSchema.parse(draft);
    return proxyCheckSchema.parse(
      (await this.api.call('POST', '/v1/proxies/check', { body }))['check'],
    );
  }
  async checkLocal(id: string): Promise<Record<string, unknown>> {
    return this.api.call('POST', `/v1/proxies/${encodeURIComponent(id)}/check-local`, {
      timeoutMs: 120_000,
    });
  }
  async checkDraftLocal(draft: ProxyDraft): Promise<Record<string, unknown>> {
    return this.api.call('POST', '/v1/proxies/check-local', {
      body: proxyDraftSchema.parse(draft),
      timeoutMs: 120_000,
    });
  }
  async importText(
    text: string,
    options: { dryRun?: boolean } = {},
  ): Promise<Record<string, unknown>> {
    return this.api.call('POST', '/v1/proxies/import', {
      body: proxyImportSchema.parse({ text, dry_run: options.dryRun ?? true }),
    });
  }
}
