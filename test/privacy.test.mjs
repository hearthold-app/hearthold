import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { matches, Policy } from '../src/privacy.mjs';

const fr = new Policy(JSON.parse(fs.readFileSync(new URL('../config/privacy.fr.json', import.meta.url), 'utf8')));

test('deny by default: an unlisted type is withheld', () => {
  assert.equal(fr.classify({ title: 'Bulletin de salaire', type: 'Fiche de paie' }).show, false);
  assert.equal(new Policy({}).classify({ title: 'x', type: 'Contrat' }).show, false);
});

test('listed types are shown, untyped follows the setting', () => {
  assert.equal(fr.classify({ title: 'Contrat habitation', type: 'Contrat' }).show, true);
  assert.equal(fr.classify({ title: 'Scan', type: null }).show, true);
  assert.equal(new Policy({ documents: { untyped: 'deny' } }).classify({ title: 'Scan', type: null }).show, false);
});

test('date-only types are withheld but flagged', () => {
  const c = fr.classify({ title: "Carte d'identité", type: "Pièce d'identité" });
  assert.equal(c.show, false);
  assert.equal(c.dateOnly, true);
});

test('recovery codes are blocked whatever the type, in title or text', () => {
  assert.equal(fr.classify({ title: 'Codes de récupération Google', type: 'Courrier' }).show, false);
  assert.equal(fr.classify({ title: 'Courrier', type: 'Courrier', content: 'Voici vos backup codes' }).show, false);
  assert.equal(fr.classify({ title: 'Seed phrase wallet', type: null }).show, false);
});

test('IBAN, NIR, card and long numbers are masked', () => {
  const t = fr.redact('IBAN FR76 3000 6000 0112 3456 7890 189, sécu 1 85 05 78 006 084 36, carte 4111 1111 1111 1111, contrat 4471 2209 8813');
  assert.match(t, /\[IBAN\]/);
  assert.match(t, /\[NIR\]/);
  assert.match(t, /\[CARD\]/);
  assert.match(t, /\[NUMBER\]/);
  assert.doesNotMatch(t, /3000 6000|006 084|4111|2209/);
});

test('short numbers, amounts and dates are kept', () => {
  assert.equal(fr.redact('Prime 312,40 € le 24/01/2027, 69003 Lyon'), 'Prime 312,40 € le 24/01/2027, 69003 Lyon');
});

test('a number that fails the Luhn check is not called a card', () => {
  assert.equal(fr.redact('ref 4970 1012 3456 7890'), 'ref [NUMBER]');
});

test('email and phone masking are opt-in', () => {
  const p = new Policy({ redact: { email: true, phone: true } });
  assert.equal(p.redact('a.b@example.org ou 06 12 34 56 78'), '[EMAIL] ou [PHONE]');
  assert.equal(fr.redact('a.b@example.org'), 'a.b@example.org');
});

test('excerpt truncates before masking and reports it', () => {
  const p = new Policy({ max_chars: 20 });
  const x = p.excerpt('a'.repeat(50));
  assert.equal(x.text.length, 20);
  assert.equal(x.truncated, true);
});

test('invalid rules are refused', () => {
  assert.throws(() => new Policy({ redact: { passport: true } }), /unknown redaction/);
  assert.throws(() => new Policy({ max_chars: 0 }), /max_chars/);
  assert.throws(() => new Policy({ documents: { untyped: 'maybe' } }), /untyped/);
});

test('prototype pollution keys are ignored when merging rules', () => {
  const p = new Policy(JSON.parse('{"__proto__": {"polluted": true}}'));
  assert.equal(p.rules.polluted, undefined);
  assert.equal({}.polluted, undefined);
});

test('reminder days per type with a default', () => {
  assert.equal(fr.reminderDays('Contrat'), 30);
  assert.equal(fr.reminderDays('Autre'), 7);
  assert.equal(fr.reminderDays(null), 7);
});

test('numbers are masked whatever stands between their groups, and in small letters', () => {
  const all = new Policy({ redact: { phone: true } }), numbers = { IBAN: ['FR76 3000 6000 0112 3456 7890 189', 'NL91 ABNA 0417 1643 00'], NIR: ['1 85 05 78 006 084 36', '1 85 05 2A 006 084 36'], CARD: ['4111 1111 1111 1111'], PHONE: ['06 12 34 56 78', '+33 6 12 34 56 78'], NUMBER: ['4471 2209 8813'] };
  for (const [label, list] of Object.entries(numbers)) for (const n of list) for (const sep of [' ', '\u00a0', '\u202f', '\u2009', '\t', '-', '\u2011', '\u2013', '.', '\u200b', '  ', '\u00a0 ', ' \u202f ', '\ufeff', ''])
    for (const v of [n, n.toLowerCase()]) assert.equal(all.redact(`Voici ${v.replaceAll(' ', sep)}.`), `Voici [${label}].`, `${label} ${JSON.stringify(sep)} ${v}`);
  assert.match(all.excerpt('Compte : fr76\u00a03000\u202f6000 0112 3456 7890 189').text, /^Compte : \[IBAN\]$/);
});

test('ordinary sentences, dates and amounts are left as they are', () => {
  for (const s of ['Du 12 mars 2026 pour deux mois', 'le12 mars 2026 pour nous deux', 'Payé 1\u202f234,56 € le 24/12/2026', 'DU 12 MARS 2026 POUR LE LOYER', 'Réf. AB12, 2 pages, 2025-2026', 'De 2020 à 2026, 12 000 km', 'Séjour 2026-12-25 - 2027-01-03', '12/03/2026 12/04/2026'])
    assert.equal(fr.redact(s), s);
});

test('masking stays fast on a hostile text', () => {
  const t = Date.now();
  for (const s of ['1 ', 'aa11 ', 'A1', '1\u00a0', '1   ', 'aa11   ', '0 1.']) new Policy({ redact: { phone: true, email: true } }).redact(s.repeat(100000));
  assert.ok(Date.now() - t < 5000, `${Date.now() - t} ms`);
});

test('identity documents: known by what is printed on them, without a type or misfiled; a letter about one stays visible', () => {
  const p = new Policy({ documents: { allowed_types: ['Courrier', 'Identité', 'Permis'], trusted_types: ['Permis'], date_only_types: ['Pièce d\'identité'] } }), see = (content, type = 'Courrier') => p.classify({ title: 'scan_001', type, content });
  for (const t of ['REPUBLIQUE FRANCAISE\nCARTE NATIONALE D IDENTITE\nNom: EXEMPLE', 'CARTE NATIONALE D’IDENTITÉ N° : 120175012345', 'P<FRAEXEMPLE<<CAMILLE<<<<<<<<<<<<', 'IDFRAEXEMPLE< < < < < < < <075012', 'PASSEPORT\nPASSPORT', 'PERMIS DE CONDUIRE RÉPUBLIQUE FRANÇAISE',
    'Permis de conduire\n1. EXEMPLE 2. CAMILLE 4a. 01.01.2020 4b. 01.01.2035', 'TITRE DE SÉJOUR / RESIDENCE PERMIT', 'carte Vitale\némise le 01/01/2020', 'Driving Licence No: EXEMP901011']) for (const type of ['Courrier', null, 'Identité']) assert.equal(see(t, type).reason, 'sensitive content', t);
  for (const t of ['Merci de joindre une copie de votre carte nationale d’identité ou passeport.', 'République française, préfecture du Rhône. Votre demande de passeport est prête.', 'Votre permis de conduire a perdu 4 points', 'Mettez à jour votre carte Vitale en pharmacie', 'if a < b then << c'])
    assert.equal(see(t).show, true, t);
  assert.equal(see('PASSEPORT PASSPORT', 'Permis').show, true, 'shown on purpose');
  assert.deepEqual([see('PASSEPORT PASSPORT', 'Pièce d\'identité').dateOnly, see('PASSEPORT PASSPORT', 'Pièce d\'identité').sensitive], [true, undefined], 'its title and date stay useful');
  assert.equal(new Policy({ documents: { sensitive_patterns: [] } }).classify({ title: 'x', type: null, content: 'PASSEPORT PASSPORT' }).show, true, 'no net, as asked');
});

test('civil status, court and bank papers: known without a type; a letter that asks for them, a tax notice and an invoice stay visible', () => {
  const p = new Policy({ documents: { allowed_types: ['Courrier'] } }), see = (content, title = 'scan_001') => p.classify({ title, type: 'Courrier', content });
  for (const t of ['EXTRAIT D’ACTE DE NAISSANCE\nCommune de Lyon', 'Acte de naissance\nLe douze mars mil neuf cent quatre-vingt-dix à huit heures, est née Camille', 'Copie intégrale - acte de mariage n° 0123', 'LIVRET DE FAMILLE\nÉpoux', 'BULLETIN N° 3\nCASIER JUDICIAIRE NATIONAL', 'TRIBUNAL JUDICIAIRE DE LYON\nJUGEMENT DE DIVORCE', 'REÇU POUR SOLDE DE TOUT COMPTE']) assert.equal(see(t).reason, 'sensitive content', t);
  for (const t of ['RIB', 'RIB_banque_2026', 'Mon rib']) assert.equal(see('IBAN FR76 3000 6000 0112 3456 7890 189', t).show, false, t);
  for (const t of ['Merci de joindre votre dernier avis d’imposition, votre livret de famille, un extrait d’acte de naissance de moins de trois mois et un RIB.', 'AVIS D’IMPÔT ÉTABLI EN 2026', 'Facture. RIB du créancier : FR76 3000 6000 0112 3456 7890 189', 'Fournir un extrait de casier judiciaire']) assert.equal(see(t).show, true, t);
  assert.equal(see('texte', 'Distribution').show, true);
});

test('sick pay: its statement is known without a type or misfiled; a contract or a letter that names it stays visible, so do benefits', () => {
  const p = new Policy({ documents: { allowed_types: ['Attestation'] } }), see = (content, title = 'scan_001') => p.classify({ title, type: 'Attestation', content }).show;
  const real = 'l’Assurance Maladie\nAttestation de paiement des indemnités journalières\nNature : maladie\nPériode du 03/11/2026 au 28/11/2026';
  for (const t of [real, 'RELEVÉ DE VOS INDEMNITÉS JOURNALIÈRES\nMontant net', 'Décompte d’indemnités journalières 03.11.2026 28.11.2026 40,12 €', real.replaceAll('\n', ' ')]) assert.equal(see(t), false, t);
  assert.equal(see('texte', 'Attestation de paiement des indemnités journalières novembre'), false);
  for (const t of ['Votre contrat prévoit des indemnités journalières en cas d’hospitalisation, du 01/01/2026 au 31/12/2026.', 'Merci de nous envoyer votre attestation de paiement des indemnités journalières dès réception.',
    'ATTESTATION DE DROITS assurance maladie', 'Attestation de paiement CAF', 'France Travail : attestation de situation']) assert.equal(see(t), true, t);
});

test('patterns: one text prepared for several lists is never taken for another, nor kept', async () => {
  const p = new Policy({ documents: { allowed_types: ['Courrier'] } }), hide = (content) => !p.classify({ title: 'x', type: 'Courrier', content }).show;
  const pad = 'mot '.repeat(60_000), secret = `${pad}PASSEPORT PASSPORT`, plain = `${pad}rien du tout ici`; // two slices, the first one the same
  for (let i = 0; i < 3; i++) assert.deepEqual([hide(secret), hide(plain), hide('PASSEPORT PASSPORT'), hide('bonjour')], [true, false, true, false]);
  assert.throws(() => matches([/a/], 'texte', () => { throw new Error('stop'); }), /stop/);
  assert.deepEqual([hide('bonjour'), hide('PASSEPORT PASSPORT')], [false, true]);
  await null;
  assert.deepEqual([hide('PASSEPORT PASSPORT'), hide('bonjour')], [true, false]);
});
