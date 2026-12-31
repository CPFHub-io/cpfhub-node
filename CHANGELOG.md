# Changelog

## 2.0.0 (unreleased)

First release with code. `@cpfhub/sdk@1.0.0` on npm was an empty package.

- `lookup(cpf)`: Consulta Simples, `GET /cpf/{cpf}` (name, gender, birth date).
- `lookupRealtime(cpf, birthDate)`: Consulta em Tempo Real at Receita Federal, `POST /cpf/realtime` (situation, deathYear, optional proof fields). 60 s default timeout, no automatic retries.
- `bulk.submit`, `bulk.status`, `bulk.wait`: `POST /cpf/bulk` and `GET /cpf/bulk/{jobId}` (up to 10,000 CPFs).
- `quota()`: `GET /quota`.
- Typed errors: `BadRequestError`, `AuthenticationError`, `ForbiddenError`, `NotFoundError`, `UnprocessableEntityError`, `RateLimitError` (`retryAfter`), `ServerError`, `CPFHubTimeoutError`, `CPFHubConnectionError`.
- Helpers: `normalizeCpf`, `isValidCpf`, `normalizeBirthDate`.
- Redirects are not followed, so the API key is never sent to another host. Network errors do not include the CPF.
- `birthDate`, `day`, `month` and `year` can be null.
- Zero runtime dependencies, ESM + CJS, TypeScript types.
