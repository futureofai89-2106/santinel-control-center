# Model de securitate și confidențialitate

## Principii

1. **Deny by default** pentru acțiuni și domenii.
2. **No credential collection:** orice câmp asociat parolelor, MFA, tokenurilor, cookie-urilor sau sesiunilor este respins recursiv.
3. **Local-only transport:** aplicația nu include client SMTP sau API de livrare.
4. **Independent approval:** autorul unei campanii nu o poate aproba.
5. **MFA for privileged actions:** aprobare, lansare, emergency stop/reset și export audit.
6. **Aggregate management reporting:** rapoartele nu afișează participanți nominali.
7. **Tamper evidence:** intrările audit au secvență, hash propriu și `previousHash`.

## Date și retenție

- Adresele sunt folosite numai în memoria procesului pentru generarea locală și nu intră în metadata audit.
- Participanții, actorii și resursele sunt referite prin HMAC pseudonimizat.
- Jurnalele redactează e-mailuri, telefoane, IPv4, JWT-uri și chei cu semantică de secret.
- Politica demonstrativă indică 90 de zile; implementarea persistentă trebuie să aplice retenția în storage.
- Cohortele mici trebuie suprimate în stratul organizațional de publicare.

## Incident response

- **SEV-3:** anomalie minoră; investigare fără oprire automată.
- **SEV-2:** incident operațional; pauză de campanie și notificarea Security Owner.
- **SEV-1:** depășire scope, colectare accidentală, acțiune reală sau confuzie cu un incident real; emergency stop imediat.

Emergency stop blochează campanii noi și lansări. Jurnalele nu se șterg. Resetarea necesită confirmarea închiderii acțiunilor critice.

## Limitări demonstrator

- Sesiunile și rolurile sunt selectate din interfață pentru demonstrație, nu autentificate de un IdP.
- Starea este în memorie și se resetează la restart.
- `.eml` rămân local pe host.
- Hash-chain-ul oferă detecția modificării în memorie, nu imutabilitate WORM.
- Cheile implicite sunt locale; producția trebuie să folosească KMS/HSM și rotație.