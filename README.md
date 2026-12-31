# @cpfhub/sdk: Node.js / TypeScript SDK for the CPFHub.io Brazilian CPF lookup API

🇺🇸 English · [🇧🇷 Português](#-português)

[![npm](https://img.shields.io/npm/v/@cpfhub/sdk)](https://www.npmjs.com/package/@cpfhub/sdk)
[![CI](https://github.com/CPFHub-io/cpfhub-node/actions/workflows/ci.yml/badge.svg)](https://github.com/CPFHub-io/cpfhub-node/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Official TypeScript client for [CPFHub.io](https://www.cpfhub.io). Zero dependencies (native `fetch`), ESM + CJS, Node 18+, Deno, Bun and edge runtimes.

- **Simple lookup** (`GET /cpf/{cpf}`): name, gender and birth date for a Brazilian CPF. 1 credit per CPF found; not found is free.
- **Real-time Receita Federal check** (`POST /cpf/realtime`): situação cadastral (registration status), death year and official proof. 1.5 credits, only on success.
- **Bulk** (`POST /cpf/bulk`, up to 10,000 CPFs per job) and **quota** (`GET /quota`, free).

**10,000+ companies · 50M+ validations · Free plan: 50 credits/month, no credit card**

## Install

```bash
npm install @cpfhub/sdk
```

> **Version 2.0.0, documented here, is not on npm yet.** The published 1.0.0 does not work. Until the release, [call the API over HTTP](https://www.cpfhub.io/en/documentation/getting-started).

## Quick start

```ts
import { CPFHub } from '@cpfhub/sdk';

const cpfhub = new CPFHub({ apiKey: process.env.CPFHUB_API_KEY! });

const person = await cpfhub.lookup('123.456.789-09');
console.log(person.name, person.gender, person.birthDate); // Fulano de Tal M 15/06/1990
```

CommonJS works too: `const { CPFHub } = require('@cpfhub/sdk');`

## Real-time check at Receita Federal

```ts
const r = await cpfhub.lookupRealtime('12345678909', '15/06/1990'); // also accepts 15061990 or 1990-06-15

r.situation;         // 'REGULAR' | 'PENDENTE DE REGULARIZAÇÃO' | 'SUSPENSA' | 'CANCELADA' | 'NULA' | 'TITULAR FALECIDO'
r.deathYear;         // number | null  (null is NOT proof of life)
r.controlCode;       // string | undefined
r.validationUrl;     // string | undefined (Receita Federal verification link)
```

| `situation` | Meaning |
|---|---|
| `REGULAR` | In good standing (the only status with no pending issues) |
| `PENDENTE DE REGULARIZAÇÃO` | Missing tax return or registration update |
| `SUSPENSA` | Incorrect or incomplete registration |
| `CANCELADA` | Registration closed |
| `NULA` | Annulled |
| `TITULAR FALECIDO` | Death recorded |

- `deathYear` is always present: an integer or `null`. `null` is **not** proof of life.
- Proof fields (`emissionDate`, `emissionTime`, `controlCode`, `validationUrl`, `validationHtmlUrl`) are optional. `validationHtmlUrl` is a public link to personal data: keep it server-side.
- Default timeout for this call is 60 s (`realtimeTimeoutMs`). The SDK **never retries automatically**. `422` (e.g. birth date mismatch), `429`, `502` and `503` are not billed. Never retry a `422` with the same data. For `429`, `502` and `503`, wait the `Retry-After` seconds, or 2, 4 and 8 seconds, and stop after 3 attempts. After a timeout (`CPFHubTimeoutError`) don't retry blindly: the POST is not idempotent and may already have been billed. Check `quota()` first.

## Bulk and quota

```ts
const job = await cpfhub.bulk.submit(['12345678909', '11144477735'], { fileName: 'customers.csv' });
const result = await cpfhub.bulk.wait(job.jobId); // polls GET /cpf/bulk/{jobId}
for (const row of result.cpfs) console.log(row.cpf, row.found, row.name);

const quota = await cpfhub.quota();
console.log(quota.plan, quota.remainingCredits);
```

Bulk uses the simple lookup (1 credit per CPF found). This SDK has no method for the real-time batch yet: call `POST /cpf/bulk/realtime` over HTTP.

## Errors

```ts
import { CPFHubError, NotFoundError, RateLimitError } from '@cpfhub/sdk';

try {
  await cpfhub.lookup('12345678909');
} catch (e) {
  if (e instanceof NotFoundError) console.log('Not found (not billed)');
  else if (e instanceof RateLimitError) console.log(`Retry in ${e.retryAfter}s`);
  else if (e instanceof CPFHubError) console.error(e.status, e.message); // message in Portuguese; branch on status
}
```

| Status | Error class | Meaning | Billed? |
|---|---|---|---|
| 400 | `BadRequestError` | Invalid CPF or birth date | No |
| 401 | `AuthenticationError` | Missing or invalid API key | No |
| 403 | `ForbiddenError` | Out of credits (plan without overage, e.g. Free) or account inactive | No |
| 404 | `NotFoundError` | CPF not found | No |
| 422 | `UnprocessableEntityError` | Wrong check digit; on real time, Receita refused (e.g. birth date mismatch) | No |
| 429 | `RateLimitError` | Rate limit: by default 30/min for simple CPF and CNPJ lookups combined, and 5/min for real time. Also too many pending batches, or the same CPF looked up over and over. Wait `retryAfter` seconds; if it is over 60 seconds, stop and look for a loop | No |
| 5xx | `ServerError` | Temporary failure (Receita Federal or credit check) | 502 and 503: no. 500 on a POST: maybe, check the quota |
| — | `CPFHubTimeoutError` / `CPFHubConnectionError` | Timeout / network error (`status` 0) | Maybe: check the quota, or whether the batch exists, before trying again |

Invalid input (a CPF without 11 digits, an unknown date format, an empty or oversized batch) throws a `TypeError`/`RangeError` before any request.

## Options

```ts
new CPFHub({
  apiKey: '...',
  timeoutMs: 30_000,          // simple lookup, bulk, quota
  realtimeTimeoutMs: 60_000,  // real-time lookup
  baseUrl: 'https://api.cpfhub.io',
  fetch,                      // custom fetch (proxies, tests)
});
```

Use the SDK on the server. Your API key must not ship to browsers.

## Pricing

Free: 50 credits/month, no card (SLA 95%). Pro: monthly credit tiers, e.g. R$ 149/month for 1,000 credits (SLA 99%). Enterprise: custom (SLA 99.9%). Simple lookup = 1 credit, real time = 1.5 credits. [cpfhub.io/precos](https://www.cpfhub.io/precos)

## Links

[Free API key](https://app.cpfhub.io) · [Docs](https://www.cpfhub.io/documentacao) · [Real-time docs](https://www.cpfhub.io/documentacao/referencia/cpf-tempo-real) · [OpenAPI](https://www.cpfhub.io/openapi.yaml) · [MCP server for AI agents](https://github.com/CPFHub-io/cpfhub-mcp) · [Status](https://app.cpfhub.io/status) · [Changelog](CHANGELOG.md) · suporte@cpfhub.io

This package covers CPF only. For CNPJ lookup and identity verification, use the [REST API](https://www.cpfhub.io/en/documentation/getting-started) with the same key.

## License

MIT

---

## 🇧🇷 Português

SDK oficial em Node.js/TypeScript da [CPFHub.io](https://www.cpfhub.io), sem dependências:

- **Consulta Simples** (`lookup`): nome, gênero e data de nascimento. 1 crédito por CPF encontrado; não encontrado não é cobrado.
- **Consulta em Tempo Real na Receita Federal** (`lookupRealtime`): situação cadastral, ano do óbito e comprovante. 1,5 crédito, só na resposta 200. Exige a data de nascimento.
- **Lote** (`bulk.submit`, até 10.000 CPFs) e **saldo** (`quota`).

```ts
import { CPFHub } from '@cpfhub/sdk';
const cpfhub = new CPFHub({ apiKey: process.env.CPFHUB_API_KEY! });

const pessoa = await cpfhub.lookup('123.456.789-09');                 // Consulta Simples
const r = await cpfhub.lookupRealtime('12345678909', '15/06/1990');   // Tempo Real na Receita
console.log(r.situation, r.deathYear); // deathYear null não prova que a pessoa está viva
```

O SDK não repete chamadas sozinho. Data de nascimento divergente (422), 429, 502 e 503 não são cobrados. Depois de um timeout, confira o saldo antes de tentar de novo: a consulta pode ter sido cobrada. Plano grátis com 50 créditos por mês, sem cartão: [app.cpfhub.io](https://app.cpfhub.io).
