# Arhitectură

```text
Browser dashboard
  ├─ Overview / Campaigns / Scenarios / Calendar
  ├─ Reports / Approval gate / Incident / Audit
  ├─ Client services: Clients / Engagements / Remediation / Registry / Catalog / Assessment / Academy
  └─ role-aware API client
            │
Node.js HTTP server
  ├─ RBAC + tenant/cohort/MFA/SoD policy
  ├─ payload safety + allowlist validator
  ├─ campaign state machine
  ├─ local .eml generator
  ├─ KPI-1.0 computation engine
  ├─ firm store (src/firm.js): validation, authorization gate, JSON persistence
  └─ pseudonymized SHA-256 audit chain
            │
  in-memory demo state + local outbox/
```

## KPI-1.0

- `RR = reported / delivered eligible × 100`
- `VR = verified / verification eligible × 100`
- `UIR = participants with unsafe interaction / delivered eligible × 100`
- `TTRᵢ = first report time − delivery time`
- `MedianTTR = median(TTR)`
- `TS = 100 × min(1, target / MedianTTR)`
- `AS = 0.40 RR + 0.30 VR + 0.20 (100 − UIR) + 0.10 TS`

Componentele neaplicabile sunt eliminate, iar ponderile rămase sunt renormalizate. Orice `CRITICAL_REAL_ACTION > 0` produce `CRITICAL_OVERRIDE`.

## Extensii de producție

Înlocuiește doar adaptoarele de margine, păstrând validarea și policy enforcement:

- IdP/OIDC și step-up MFA;
- PostgreSQL pentru evenimente append-only;
- coadă cu idempotency și limitare de rată;
- KMS/HSM pentru HMAC și hash-chain anchors;
- WORM/object-lock pentru audit;
- SIEM pentru evenimente de securitate;
- serviciu de e-mail aprobat și sandboxed.