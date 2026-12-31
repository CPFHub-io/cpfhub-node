import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CPFHub, VERSION, NotFoundError, RateLimitError, AuthenticationError, ForbiddenError,
  BadRequestError, UnprocessableEntityError, ServerError, CPFHubTimeoutError, CPFHubConnectionError,
  CPFHubError, isValidCpf, normalizeBirthDate,
} from '../dist/index.mjs';

/** Mock fetch: records calls and replays queued responses. No network, no credits. */
function mockFetch(...responses) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init, body: init.body ? JSON.parse(init.body) : undefined });
    const r = responses.shift();
    if (!r) throw new Error('unexpected call');
    if (r instanceof Error) throw r;
    if (r.hang) {
      return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
    }
    return new Response(r.body === undefined ? '' : JSON.stringify(r.body), {
      status: r.status ?? 200,
      headers: { 'content-type': 'application/json', ...(r.headers ?? {}) },
    });
  };
  fn.calls = calls;
  return fn;
}

const person = { cpf: '12345678909', name: 'Fulano de Tal', nameUpper: 'FULANO DE TAL', gender: 'M', birthDate: '15/06/1990', day: 15, month: 6, year: 1990 };

test('requires apiKey', () => {
  assert.throws(() => new CPFHub({}), TypeError);
});

test('lookup: GET /cpf/{digits} with x-api-key, unwraps data', async () => {
  const f = mockFetch({ body: { success: true, data: person } });
  const c = new CPFHub({ apiKey: 'k', fetch: f });
  const p = await c.lookup('123.456.789-09');
  assert.deepEqual(p, person);
  assert.equal(f.calls[0].url, 'https://api.cpfhub.io/cpf/12345678909');
  assert.equal(f.calls[0].init.method, 'GET');
  assert.equal(f.calls[0].init.headers['x-api-key'], 'k');
  assert.equal(f.calls[0].init.headers['user-agent'], `cpfhub-node/${VERSION}`);
  assert.equal(f.calls[0].init.headers.authorization, undefined);
});

test('lookup rejects bad input locally (no request)', async () => {
  const f = mockFetch();
  const c = new CPFHub({ apiKey: 'k', fetch: f });
  await assert.rejects(c.lookup('123'), TypeError);
  assert.equal(f.calls.length, 0);
});

test('lookup 404 -> NotFoundError with message from error.message', async () => {
  const f = mockFetch({ status: 404, body: { success: false, data: null, error: { message: 'CPF não encontrado na base de dados' } } });
  const c = new CPFHub({ apiKey: 'k', fetch: f });
  await assert.rejects(c.lookup('12345678909'), (e) => {
    assert.ok(e instanceof NotFoundError);
    assert.ok(e instanceof CPFHubError);
    assert.equal(e.status, 404);
    assert.equal(e.message, 'CPF não encontrado na base de dados');
    return true;
  });
});

test('error mapping and both error body formats', async () => {
  const cases = [
    [400, { success: false, data: null, error: { message: 'CPF inválido. Deve conter 11 dígitos.' } }, BadRequestError],
    [401, { success: false, error: 'API Key inválida' }, AuthenticationError],
    [403, { success: false, error: 'Limite de créditos excedido' }, ForbiddenError],
    [422, { success: false, data: null, error: { message: 'CPF inválido. Dígito verificador incorreto.' } }, UnprocessableEntityError],
    [500, { success: false, error: 'Erro ao validar assinatura' }, ServerError],
    [503, { success: false, error: 'usage_unavailable', message: 'Não foi possível verificar o saldo de créditos. Tente novamente.' }, ServerError],
  ];
  for (const [status, body, Cls] of cases) {
    const c = new CPFHub({ apiKey: 'k', fetch: mockFetch({ status, body }) });
    await assert.rejects(c.lookup('12345678909'), (e) => {
      assert.ok(e instanceof Cls, `${status} -> ${Cls.name}`);
      assert.equal(e.status, status);
      assert.equal(e.message, body.error?.message ?? body.message ?? body.error);
      return true;
    });
  }
});

test('429 -> RateLimitError with retryAfter', async () => {
  const f = mockFetch({ status: 429, headers: { 'retry-after': '12' }, body: { success: false, data: null, error: { message: 'Limite de requisições por minuto excedido.' } } });
  const c = new CPFHub({ apiKey: 'k', fetch: f });
  await assert.rejects(c.lookup('12345678909'), (e) => e instanceof RateLimitError && e.retryAfter === 12);
  assert.equal(f.calls.length, 1, 'no automatic retry');
});

test('lookupRealtime: POST body, normalizes birthDate, deathYear null kept', async () => {
  const data = { cpf: '12345678909', name: 'FULANO DE TAL', birthDate: '15/06/1990', deathYear: null, situation: 'REGULAR', controlCode: 'A1B2.C3D4.E5F6.7890' };
  const f = mockFetch({ body: { success: true, data } });
  const c = new CPFHub({ apiKey: 'k', fetch: f });
  const r = await c.lookupRealtime('123.456.789-09', '15061990');
  assert.equal(f.calls[0].url, 'https://api.cpfhub.io/cpf/realtime');
  assert.equal(f.calls[0].init.method, 'POST');
  assert.equal(f.calls[0].init.headers['content-type'], 'application/json');
  assert.deepEqual(f.calls[0].body, { cpf: '12345678909', birthDate: '15/06/1990' });
  assert.equal(r.situation, 'REGULAR');
  assert.equal(r.deathYear, null);
  assert.equal(r.validationUrl, undefined);
});

test('lookupRealtime: deathYear defaults to null when absent; integer passes through', async () => {
  const c1 = new CPFHub({ apiKey: 'k', fetch: mockFetch({ body: { success: true, data: { cpf: '1', name: 'X', birthDate: '01/01/1950', situation: 'REGULAR' } } }) });
  assert.equal((await c1.lookupRealtime('12345678909', '01/01/1950')).deathYear, null);
  const c2 = new CPFHub({ apiKey: 'k', fetch: mockFetch({ body: { success: true, data: { cpf: '1', name: 'X', birthDate: '01/01/1950', situation: 'TITULAR FALECIDO', deathYear: 2020 } } }) });
  assert.equal((await c2.lookupRealtime('12345678909', '1950-01-01')).deathYear, 2020);
});

test('lookupRealtime: default timeout is 60s', () => {
  const c = new CPFHub({ apiKey: 'k', fetch: mockFetch() });
  assert.ok(c.realtimeTimeoutMs >= 60_000);
});

test('lookupRealtime: 422 birth date mismatch, 502 and 503 are not retried', async () => {
  for (const [status, Cls] of [[422, UnprocessableEntityError], [502, ServerError], [503, ServerError]]) {
    const f = mockFetch({ status, body: { success: false, data: null, error: { message: 'x' } } }, { body: { success: true, data: {} } });
    const c = new CPFHub({ apiKey: 'k', fetch: f });
    await assert.rejects(c.lookupRealtime('12345678909', '15/06/1990'), Cls);
    assert.equal(f.calls.length, 1);
  }
});

test('lookupRealtime: timeout -> CPFHubTimeoutError, never retried', async () => {
  const f = mockFetch({ hang: true }, { body: { success: true, data: {} } });
  const c = new CPFHub({ apiKey: 'k', fetch: f, realtimeTimeoutMs: 30 });
  await assert.rejects(c.lookupRealtime('12345678909', '15/06/1990'), (e) => {
    assert.ok(e instanceof CPFHubTimeoutError);
    assert.match(e.message, /do not retry/);
    return true;
  });
  assert.equal(f.calls.length, 1);
});

test('lookupRealtime rejects invalid birthDate locally', async () => {
  const f = mockFetch();
  const c = new CPFHub({ apiKey: 'k', fetch: f });
  await assert.rejects(c.lookupRealtime('12345678909', '1990/06/15'), TypeError);
  assert.equal(f.calls.length, 0);
});

test('network failure -> CPFHubConnectionError', async () => {
  const c = new CPFHub({ apiKey: 'k', fetch: mockFetch(new TypeError('fetch failed')) });
  await assert.rejects(c.lookup('12345678909'), CPFHubConnectionError);
});

test('redirects are not followed and become an error', async () => {
  const f = mockFetch({ status: 302, body: {}, headers: { location: 'https://example.com/' } });
  const c = new CPFHub({ apiKey: 'k', fetch: f });
  await assert.rejects(c.lookup('12345678909'), (e) => e instanceof CPFHubError && e.status === 302);
  assert.equal(f.calls[0].init.redirect, 'manual');
});

test('network errors do not expose the CPF', async () => {
  const c = new CPFHub({ apiKey: 'k', fetch: mockFetch(new Error('failed https://api.cpfhub.io/cpf/12345678909')) });
  await assert.rejects(c.lookup('12345678909'), (e) => {
    assert.ok(e instanceof CPFHubConnectionError);
    assert.ok(!`${e.stack}${e.cause ?? ''}`.includes('/cpf/12345678909'));
    return true;
  });
});

test('quota: GET /quota', async () => {
  const q = { plan: 'Básico', remainingCredits: 750, usedCredits: 250.5, billingStatus: 'active', userId: 'u', email: 'e@x.com' };
  const f = mockFetch({ body: { success: true, data: q } });
  const c = new CPFHub({ apiKey: 'k', fetch: f, baseUrl: 'https://example.test/' });
  assert.deepEqual(await c.quota(), q);
  assert.equal(f.calls[0].url, 'https://example.test/quota');
});

test('bulk: submit, status, wait', async () => {
  const job = { jobId: 'job-1', status: 'processing', totalRecords: 2, invalid: 0 };
  const processing = { id: 'job-1', status: 'processing', cpfs: [] };
  const done = { id: 'job-1', status: 'done', found: 1, not_found: 1, cpfs: [{ cpf: '11144477735', found: true, name: 'Ana' }] };
  const f = mockFetch({ status: 202, body: { success: true, data: job } }, { body: { success: true, data: processing } }, { body: { success: true, data: done } });
  const c = new CPFHub({ apiKey: 'k', fetch: f });
  const j = await c.bulk.submit(['111.444.777-35', '52998224725'], { fileName: 'x.csv' });
  assert.deepEqual(j, job);
  assert.deepEqual(f.calls[0].body, { cpfs: ['111.444.777-35', '52998224725'], fileName: 'x.csv' });
  assert.equal(f.calls[0].url, 'https://api.cpfhub.io/cpf/bulk');
  const s = await c.bulk.wait('job-1', { intervalMs: 1 });
  assert.equal(s.status, 'done');
  assert.equal(f.calls[2].url, 'https://api.cpfhub.io/cpf/bulk/job-1');
});

test('bulk: rejects empty and > 10,000 locally', async () => {
  const f = mockFetch();
  const c = new CPFHub({ apiKey: 'k', fetch: f });
  await assert.rejects(c.bulk.submit([]), TypeError);
  await assert.rejects(c.bulk.submit(new Array(10_001).fill('12345678909')), RangeError);
  assert.equal(f.calls.length, 0);
});

test('helpers', () => {
  assert.equal(isValidCpf('529.982.247-25'), true);
  assert.equal(isValidCpf('11111111111'), false);
  assert.equal(isValidCpf('52998224724'), false);
  assert.equal(normalizeBirthDate('1990-06-15'), '15/06/1990');
});
