'use strict';

const scenarios = [
  ['password-reset','Resetare parolă urgentă','Beginner','General','Parola expiră astăzi','Urgență artificială; expeditor neașteptat; proces neobișnuit','Folosește portalul cunoscut și raportează mesajul, fără a introduce credențiale.',70,10],
  ['storage-full','Microsoft 365 storage full','Beginner','General','Spațiul de stocare este aproape epuizat','Presiune temporală; solicitare nesolicitată; destinație neconfirmată','Verifică spațiul direct în serviciul cunoscut, nu din mesaj.',70,10],
  ['courier','Curier / colet blocat','Beginner','General','Livrarea coletului nu a putut fi efectuată','Context neașteptat; cerere de actualizare; urgență','Nu furniza date; verifică livrarea prin canalul oficial.',60,15],
  ['hr-benefits','Beneficiu HR / bonus','Beginner','HR','Beneficiu nou pentru angajați','Ofertă limitată; expeditor neobișnuit; proces HR necunoscut','Confirmă beneficiul în portalul HR sau cu echipa HR.',65,12],
  ['voicemail','Mesaj vocal','Beginner','IT','Ai primit un mesaj vocal nou','Notificare nesolicitată; lipsă context; acțiune imediată','Accesează mesageria prin aplicația cunoscută.',70,10],
  ['security-alert','Alertă de securitate','Beginner','General','Activitate neobișnuită detectată','Teamă; urgență; solicitare de verificare din mesaj','Deschide direct portalul de securitate și raportează.',80,8],
  ['calendar-invite','Invitație calendar','Beginner','HR','Invitație: Quarterly Planning Review','Organizator necunoscut; link extern; context absent','Verifică organizatorul și scopul înainte de acceptare.',60,15],
  ['shared-document','Document SharePoint','Intermediate','HR','Un document a fost partajat cu tine','Partajare neașteptată; permisiuni; expeditor similar','Verifică expeditorul printr-un canal cunoscut.',75,8],
  ['teams-invite','Invitație Teams','Intermediate','HR','Ai fost adăugat într-o conversație','Invitație externă; link neobișnuit; lipsă context','Deschide Teams direct și verifică invitația.',70,10],
  ['docusign','Document pentru semnare','Intermediate','Finance','Document disponibil pentru semnare','Document neașteptat; termen scurt; expeditor extern','Confirmă documentul și solicitantul înainte de semnare.',75,8],
  ['vendor-bank','Schimbare IBAN furnizor','Intermediate','Finance','Actualizare coordonate bancare','Schimbare financiară prin e-mail; presiune; canal nou','Sună furnizorul folosind datele deja aprobate și respectă dual-approval.',85,5],
  ['payroll','Actualizare payroll','Intermediate','HR','Actualizare cont salariu','Posibilă impersonare; consecință financiară; lipsă proces','Folosește fluxul HR autorizat și verifică identitatea.',80,7],
  ['fake-support','Support IT fals','Intermediate','IT','Problemă tehnică detectată pe laptop','Contact neașteptat; solicitare de acțiune; limbaj vag','Verifică ticketul și identitatea suportului în sistemul autorizat.',90,3],
  ['vpn-update','Actualizare VPN','Intermediate','IT','Actualizare VPN obligatorie','Instalare nesolicitată; urgență; sursă neconfirmată','Folosește catalogul software aprobat și raportează.',85,5],
  ['mfa-fatigue','MFA fatigue','Intermediate','IT','Authentication issue — action required','MFA neinițiat; explicație tehnică vagă; presiune','Respinge orice solicitare MFA neinițiată și raportează imediat.',90,3],
  ['qr-phishing','QR phishing','Intermediate','General','Confirmare rapidă prin cod QR','Destinație ascunsă; transfer pe telefon; urgență','Nu scana coduri nesolicitate; verifică sursa și raportează.',75,8],
  ['oauth-consent','OAuth consent','Intermediate','IT','Aplicație nouă de colaborare','Permisiuni excesive; publisher necunoscut; lipsă aprobare','Verifică aplicația, publisher-ul și permisiunile cu Security.',90,3],
  ['invoice','Factură neașteptată','Intermediate','Finance','Factura restantă — acțiune necesară','Furnizor necunoscut; presiune; atașament nesolicitat','Verifică furnizorul, PO-ul și factura în sistemul Finance.',85,5],
  ['ceo-fraud','CEO/CFO urgent request','Advanced','Finance','Confidențial — am nevoie de ajutor','Autoritate; urgență; secret; evitarea procesului','Verifică independent și păstrează dual-approval.',85,5],
  ['gift-cards','Solicitare gift cards','Advanced','Finance','Achiziție urgentă pentru management','Secret; autoritate; plată atipică; presiune','Nu continua; verifică solicitantul și raportează.',85,5],
  ['pii-request','Solicitare date angajați','Advanced','HR','Raport urgent pentru management','Cerere vagă; date excesive; scop nedefinit','Aplică minimizarea datelor și validează scopul și solicitantul.',80,7],
  ['privileged-access','Acces privilegiat urgent','Advanced','IT','Incident critic — acces temporar necesar','Admin access; terță parte; fără incident ID; ocolire PAM','Confirmă incidentul și folosește PAM/JIT/JEA.',90,3],
  ['deepfake','Impersonare executiv / deepfake','Advanced','General','Mesaj urgent din partea conducerii','Canal neobișnuit; urgență; autoritate; solicitare sensibilă','Folosește verificarea out-of-band și procedura de incident.',85,5],
  ['multi-stage','Scenariu multi-stage','Advanced','General','Document → follow-up → acțiune sensibilă','Încredere construită gradual; schimbare de context; escaladare','Reevaluează fiecare etapă și verifică înaintea acțiunii sensibile.',85,5]
].map(([id,name,difficulty,cohort,subject,clues,feedback,reportTarget,unsafeMax]) => ({
  id,name,difficulty,cohort,channel: id === 'qr-phishing' ? 'QR' : 'Email',subject,
  message: `${subject}. Acesta este un mesaj simulat pentru un exercițiu autorizat. [ACȚIUNE SIMULATĂ — FĂRĂ LINK REAL]`,
  clues: clues.split('; '),feedback,targets:{reportRate:reportTarget,unsafeInteractionMax:unsafeMax}
}));

const calendar = [
  [1,'Beginner','Security alert','Security alert','Security alert','Baseline și raportare'],
  [2,'Beginner','M365 storage','HR benefits','VPN update','Identificarea urgenței'],
  [3,'Beginner','Factură neașteptată','CV neașteptat','Ticket / voicemail','Atașamente nesolicitate'],
  [4,'Evaluare','Micro-training + retest','Micro-training + retest','Micro-training + retest','Feedback fără penalizare'],
  [5,'Intermediate','Schimbare IBAN','Payroll update','Support IT fals','Verificare out-of-band'],
  [6,'Intermediate','DocuSign / factură','Document SharePoint','MFA fatigue','Rezistență la proces'],
  [7,'Intermediate','QR furnizor','Calendar / Teams','OAuth consent','Permisiuni și destinații'],
  [8,'Evaluare','Retest','Retest','Retest','Măsurarea progresului'],
  [9,'Advanced','CEO/CFO request','Impersonare management','Privileged access','Autoritate și urgență'],
  [10,'Advanced','Vendor BEC','Solicitare date','Resetare MFA/admin','Protejarea acțiunilor sensibile'],
  [11,'Advanced','Multi-stage BEC','Multi-stage document','Multi-stage support','Identificare înainte de etapa finală'],
  [12,'Final','Exercițiu combinat','Exercițiu combinat','Exercițiu combinat','KPI și raport final']
].map(([week,level,Finance,HR,IT,objective]) => ({week,level,Finance,HR,IT,objective}));

module.exports = { scenarios, calendar };