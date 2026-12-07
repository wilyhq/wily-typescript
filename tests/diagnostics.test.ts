import { describe, expect, it } from 'vitest';
import { diagnosticReportSchema, diagnosticTimingSchema } from '../src/index.ts';
import { proxyCheckSchema } from '../src/proxies/domain.ts';

describe('local diagnostics', () => {
  it('accepts legacy reports without fabricating timing', () => {
    expect(
      diagnosticReportSchema.parse({ check_id: 'synthetic', future: true }).timing,
    ).toBeUndefined();
  });
  it('keeps echo geography and server city without inventing missing locations', () => {
    const report = diagnosticReportSchema.parse({
      check_id: 'synthetic',
      summary: { exit_ip: '203.0.113.1', exit_country: 'DE', exit_city: null },
    });
    expect(report.summary?.exit_city).toBeNull();
    expect(report.summary?.exit_ip).toBe('203.0.113.1');
    expect(proxyCheckSchema.parse({ status: 'ok', exit_city: 'Example City' }).exit_city).toBe(
      'Example City',
    );
  });
  it('distinguishes zero from unavailable and rejects negative intervals', () => {
    const timing = {
      schema_version: 1,
      clock: 'monotonic',
      vantage: 'local',
      total_duration_us: 12,
      attempts: [
        {
          attempt_id: 'echo',
          connection_id: 'echo',
          phases: [
            {
              phase: 'proxy_tcp',
              start_offset_us: 0,
              duration_us: 0,
              state: 'ok',
              reason_code: null,
            },
            {
              phase: 'remote_dns',
              start_offset_us: null,
              duration_us: null,
              state: 'unavailable',
              reason_code: 'inside_proxy_tunnel',
            },
          ],
        },
      ],
    };
    const parsed = diagnosticTimingSchema.parse(timing);
    expect(parsed.attempts[0]?.phases.map((p) => p.duration_us)).toEqual([0, null]);
    expect(diagnosticTimingSchema.safeParse({ ...timing, total_duration_us: -1 }).success).toBe(
      false,
    );
  });
});
