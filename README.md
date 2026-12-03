# Sentinel Control Center

Interfață web integrată pentru operarea **simulărilor autorizate de cybersecurity awareness**. Pachetul unește biblioteca de scenarii, calendarul pe 12 săptămâni, aprobarea campaniilor, motorul KPI, rapoartele pe cohorte, RBAC, auditul hash-chain și procedura de incident într-un singur panou de comandă.

> **Limită de siguranță:** acest build nu trimite e-mail extern. O lansare aprobată generează numai fișiere `.eml` locale în `outbox/`, iar destinatarii acceptați aparțin exclusiv domeniilor IANA rezervate `example.com`, `example.org` și `example.net`.

## Pornire

```bash
npm start
```

Deschide `http://127.0.0.1:4173`.

## Teste

```bash
npm test
npm run test:security
npm run test:access
npm run test:audit
npm run test:coverage
npm run ci
```

Aplicația folosește numai module Node.js standard și nu are dependențe npm runtime.

## Ce este integrat

- **Dashboard executiv:** stare program, trend S1/S4/S8/S12, scor agregat și campanii active.
- **24 de scenarii:** Beginner, Intermediate și Advanced, cu mesaj simulat, indicii de suspiciune, feedback educațional și ținte.
- **Plan de 12 săptămâni:** variante pentru Finance, HR și IT, inclusiv retestări și exerciții multi-stage.
- **Campaign wizard:** scope, destinatari, confirmare de autorizare, safety gate și review.
- **Approval gate:** blocare dacă lipsește un control obligatoriu; separarea atribuțiilor la aprobare.
- **Safe local generation:** allowlist server-side, revalidare la lansare, fără linkuri reale și fără transport SMTP.
- **Motor KPI:** Report Rate, Verification Rate, Unsafe Interaction Rate, Median/P25/P75/P90 TTR, Awareness Score și critical override.
- **Rapoarte:** Executive, Finance, HR și IT, construite din numărători/numitori, nu din media procentelor.
- **RBAC:** `viewer`, `analyst`, `campaign_manager`, `security_admin`, `auditor`, `service_ingestor`.
- **Audit:** append-only logic, secvențe și hash-chain SHA-256; actori/resurse pseudonimizate; export CSV.
- **Incident response:** SEV-1/2/3, emergency stop global și reset numai după închiderea acțiunilor critice.
- **CI:** teste blocante, coverage, npm audit, CodeQL și Gitleaks.

## Roluri demonstrative

Schimbă rolul din profilul din stânga-jos:

| Rol | Capacități relevante |
|---|---|
| Campaign manager | Creează campanii; nu își poate aproba propria campanie |
| Security admin | Aprobare, lansare, emergency stop și export cu MFA demonstrativ |
| Analyst | Calcule KPI și citire audit |
| Auditor | Citire/export audit |
| Viewer | Vizualizare dashboard și rapoarte |

## Flux sigur de campanie

1. Campaign manager configurează scenariul, cohorta și fereastra.
2. Serverul validează destinatarii și cele 10 controale BLOCKER.
3. Campania intră în `PENDING_APPROVAL`.
4. Un alt actor, cu rol `security_admin` și MFA, aprobă.
5. Lansarea produce `.eml` în `outbox/`; nu există transmisie externă.
6. Toate deciziile `ALLOW`/`DENY` și schimbările sunt auditate.

## Adaptări necesare înainte de producție

Buildul este un demonstrator local. Pentru o integrare organizațională sunt necesare adaptoare aprobate pentru IdP/MFA, KMS/HSM, bază de date tranzacțională, stocare WORM, SIEM și un transport de e-mail autorizat. Nu activa transportul extern înainte de threat modeling, review juridic/privacy și validarea proceselor organizației.