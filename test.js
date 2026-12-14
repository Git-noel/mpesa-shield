/* Run with: node test.js */
const NLP = require('./js/NLPEngine.js'), IE = require('./js/InferenceEngine.js');
const kb = require('./kb.json'), cases = require('./presets.json').concat([
  { label: 'Ordinary chat', sender: '0712345678', text: "I don't know, see you after shopping.", expect: 'LIKELY GENUINE' },
  { label: 'Kiswahili PIN demand', sender: '0799000111', text: 'Tuma pin yako sasa hivi ama line itafungwa.', expect: 'FRAUD' },
  { label: 'Money request', sender: '0700111222', text: "Kindly help me with 500, I'll refund tomorrow.", expect: 'SUSPICIOUS' },
  { label: 'Family emergency', sender: '0711000222', text: 'Hi mum, my phone is broken. Send 2000 to this number, I will explain later.', expect: 'FRAUD' },
  { label: 'Safety advice', sender: '0712000000', text: 'Never send money to this number, it is a scam.', expect: 'LIKELY GENUINE' }
]);
const nlp = new NLP(kb), ie = new IE(kb.rules);
let pass = 0;
for (const c of cases) {
  const a = nlp.analyse(c.text, c.sender), r = ie.run(a.facts);
  const ok = r.verdict === c.expect; pass += ok;
  console.log(ok ? 'PASS' : 'FAIL', c.label.padEnd(18), r.verdict.padEnd(15), r.fraud.toFixed(2), r.trace.map(t => t.id).join('>'));
}
console.log(`${pass}/${cases.length} passed, ${kb.rules.length} rules`);
process.exit(pass === cases.length ? 0 : 1);
