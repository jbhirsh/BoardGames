// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { CLAUDE_MAX_RETRIES, isSpentLimit, isTransient, onceMore } from '../../api/_lib/claude';

/** An error as the Anthropic SDK throws it, by the fields isTransient reads. */
const sdkError = (fields: { name?: string; status?: number; type?: string; errorCode?: string | null }) =>
  Object.assign(new Error('failed'), fields);

describe('isTransient', () => {
  it('is a 5xx (529 overloaded included), an error sent in a stream, or a dropped connection', () => {
    expect(isTransient(sdkError({ name: 'OverloadedError', status: 529, type: 'overloaded_error' }))).toBe(true);
    expect(isTransient(sdkError({ name: 'InternalServerError', status: 500 }))).toBe(true);
    expect(isTransient(sdkError({ name: 'APIError', type: 'overloaded_error' }))).toBe(true);
    expect(isTransient(sdkError({ name: 'APIError', type: 'api_error' }))).toBe(true);
    expect(isTransient(sdkError({ name: 'APIConnectionError' }))).toBe(true);
  });

  it('is not a timeout, an abort, a 4xx or anything else', () => {
    expect(isTransient(sdkError({ name: 'APIConnectionTimeoutError' }))).toBe(false);
    expect(isTransient(sdkError({ name: 'APIUserAbortError' }))).toBe(false);
    expect(isTransient(sdkError({ name: 'RateLimitError', status: 429, type: 'rate_limit_error' }))).toBe(false);
    expect(isTransient(sdkError({ name: 'BadRequestError', status: 400, type: 'invalid_request_error' }))).toBe(false);
    // A status decides, even beside a type that would otherwise retry.
    expect(isTransient(sdkError({ status: 400, type: 'api_error' }))).toBe(false);
    expect(isTransient(sdkError({ name: 'NotImplementedError', status: 501 }))).toBe(false);
    expect(isTransient(new Error('boom'))).toBe(false);
    expect(isTransient(null)).toBe(false);
    expect(isTransient('overloaded')).toBe(false);
  });
});

describe('onceMore', () => {
  it('answers the first try when it works', async () => {
    const call = vi.fn().mockResolvedValue('answer');
    expect(await onceMore(call)).toBe('answer');
    expect(call).toHaveBeenCalledTimes(1);
  });

  it('tries once more at once after a transient failure, and rethrows the second', async () => {
    const overloaded = sdkError({ status: 529 });
    const call = vi.fn().mockRejectedValueOnce(overloaded).mockResolvedValueOnce('answer');
    expect(await onceMore(call)).toBe('answer');
    expect(call).toHaveBeenCalledTimes(2);

    const again = vi.fn().mockRejectedValue(overloaded);
    await expect(onceMore(again)).rejects.toBe(overloaded);
    expect(again).toHaveBeenCalledTimes(2);
  });

  it('rethrows any other failure without trying again', async () => {
    const bad = sdkError({ status: 400 });
    const call = vi.fn().mockRejectedValue(bad);
    await expect(onceMore(call)).rejects.toBe(bad);
    expect(call).toHaveBeenCalledTimes(1);
  });

  it('leaves the SDK no retries of its own, as they pause', () => {
    expect(CLAUDE_MAX_RETRIES).toBe(0);
  });
});

describe('isSpentLimit', () => {
  it('is a billing error, or a spend limit named by its error code', () => {
    expect(isSpentLimit(sdkError({ status: 402, type: 'billing_error' }))).toBe(true);
    for (const errorCode of [
      'enforced_spend_limit_reached',
      'contract_spend_limit_reached',
      'linked_organization_spend_limit_reached',
    ]) {
      expect(isSpentLimit(sdkError({ status: 429, type: 'rate_limit_error', errorCode }))).toBe(true);
    }
  });

  it('is not a plain rate limit, a bad request, another code, or anything else', () => {
    expect(isSpentLimit(sdkError({ status: 429, type: 'rate_limit_error', errorCode: null }))).toBe(false);
    expect(isSpentLimit(sdkError({ status: 400, type: 'invalid_request_error' }))).toBe(false);
    expect(isSpentLimit(sdkError({ status: 429, errorCode: 'ramp_limit_exceeded' }))).toBe(false);
    expect(isSpentLimit(new Error('spend limit reached'))).toBe(false);
    expect(isSpentLimit(undefined)).toBe(false);
  });
});
