'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { assertSafeShape, sanitizeText, redact, pseudonymize, parseMailbox, validateRecipients } = require('../src/security');

test('accepts normal campaign payload',()=>assert.equal(assertSafeShape({campaign:{name:'Safe'}}),true));
for(const key of ['password','passwd','mfa_code','otp','access_token','refresh_token','token','cookie','session_id','credit_card','cvv','secret']){
  test(`rejects forbidden field ${key}`,()=>assert.throws(()=>assertSafeShape({[key]:'x'}),/FORBIDDEN_FIELD/));
}
test('rejects forbidden field when nested',()=>assert.throws(()=>assertSafeShape({a:{b:{password:'x'}}}),/FORBIDDEN_FIELD/));
test('rejects constructor key',()=>{const x=JSON.parse('{"constructor":{"prototype":{"polluted":true}}}');assert.throws(()=>assertSafeShape(x),/PROTOTYPE_POLLUTION/)});
test('rejects __proto__ key',()=>{const x=JSON.parse('{"__proto__":{"polluted":true}}');assert.throws(()=>assertSafeShape(x),/PROTOTYPE_POLLUTION/)});
test('rejects excessive depth',()=>assert.throws(()=>assertSafeShape({a:{b:{c:{d:{e:1}}}}},{maxDepth:2}),/PAYLOAD_TOO_DEEP/));
test('rejects excessive keys',()=>assert.throws(()=>assertSafeShape({a:1,b:2,c:3},{maxKeys:2}),/PAYLOAD_TOO_LARGE/));
test('rejects unsafe prototype',()=>assert.throws(()=>assertSafeShape(new Date()),/UNSAFE_PROTOTYPE/));
test('removes bidi controls',()=>assert.equal(sanitizeText('safe\u202Etxt'),'safetxt'));
test('removes control bytes',()=>assert.equal(sanitizeText('a\u0000b'),'ab'));
test('removes CRLF to prevent header injection',()=>assert.equal(sanitizeText('Ana\r\nBcc: victim@example.com'),'AnaBcc: victim@example.com'));
test('enforces text length',()=>assert.equal(sanitizeText('abcdef',3),'abc'));
test('redacts email',()=>assert.equal(redact('mail a@b.com now'),'mail [REDACTED_EMAIL] now'));
test('redacts IPv4 address',()=>assert.equal(redact('from 10.0.0.1'),'from [REDACTED_IP]'));
test('redacts phone',()=>assert.equal(redact('call +40 722 123 456'),'call [REDACTED_PHONE]'));
test('redacts secret keys recursively',()=>assert.equal(redact({token:'abc'}).token,'[REDACTED_SECRET]'));
test('pseudonym is deterministic',()=>assert.equal(pseudonymize('same','k'),pseudonymize('same','k')));
test('different secrets yield different pseudonyms',()=>assert.notEqual(pseudonymize('same','a'),pseudonymize('same','b')));
test('parses named mailbox',()=>assert.deepEqual(parseMailbox('Ana Popescu <ANA@example.com>'),{name:'Ana Popescu',email:'ana@example.com'}));
test('parses bare mailbox',()=>assert.deepEqual(parseMailbox('ana@example.com'),{name:'',email:'ana@example.com'}));
test('rejects malformed mailbox',()=>assert.equal(parseMailbox('not-an-email'),null));
test('allows only configured domain',()=>assert.equal(validateRecipients('a@example.com',['example.com']).length,1));
test('rejects external recipient',()=>assert.throws(()=>validateRecipients('a@real-company.com',['example.com']),/DOMAIN_NOT_ALLOWED/));
test('requires at least one recipient',()=>assert.throws(()=>validateRecipients('', ['example.com']),/RECIPIENTS_REQUIRED/));
test('limits recipient batch size',()=>assert.throws(()=>validateRecipients(Array.from({length:251},(_,i)=>`u${i}@example.com`),['example.com']),/RECIPIENT_LIMIT/));