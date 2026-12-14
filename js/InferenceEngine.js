/* InferenceEngine.js : forward chaining with conflict resolution and MYCIN certainty factors. */
(function (root) {
'use strict';

function combine(a, b) {
  if (a >= 0 && b >= 0) return a + b * (1 - a);
  if (a < 0 && b < 0) return a + b * (1 + a);
  const d = 1 - Math.min(Math.abs(a), Math.abs(b));
  return d === 0 ? 0 : (a + b) / d;
}

class InferenceEngine {
  constructor(rules) { this.rules = rules; }

  run(initialFacts) {
    const facts = { ...initialFacts }, fired = new Set(), trace = [];
    let fraud = 0;
    for (;;) {
      /* Match: rules whose conditions hold and that have not fired yet (refraction).
         Negative conditions wait until no higher-salience rule is left, because we pick one at a time. */
      const agenda = this.rules.filter(r => !fired.has(r.id) &&
        r.if.all.every(f => (facts[f] || 0) > 0) &&
        !r.if.none.some(f => (facts[f] || 0) > 0));
      if (!agenda.length) break;
      /* Conflict resolution: salience, then specificity, then certainty, then rule id */
      agenda.sort((x, y) => y.salience - x.salience ||
        (y.if.all.length + y.if.none.length) - (x.if.all.length + x.if.none.length) ||
        Math.abs(y.cf) - Math.abs(x.cf) || x.id.localeCompare(y.id));
      const rule = agenda[0];
      fired.add(rule.id);
      const premise = rule.if.all.length ? Math.min(...rule.if.all.map(f => facts[f])) : 1;
      const cf = rule.cf * premise;
      if (rule.then === 'fraud') fraud = combine(fraud, cf);
      else facts[rule.then] = combine(facts[rule.then] || 0, cf);
      trace.push({ id: rule.id, name: rule.name, then: rule.then, cf, running: fraud, conflictSet: agenda.length });
    }
    const verdict = fraud >= 0.6 ? 'FRAUD' : fraud >= 0.25 ? 'SUSPICIOUS' : fraud > -0.25 ? 'UNCERTAIN' : 'LIKELY GENUINE';
    const advice = {
      'FRAUD': 'Do not reply, call, dial or send money. Forward the SMS to 333.',
      'SUSPICIOUS': 'Verify your balance in the M-PESA menu and call Safaricom on 100.',
      'UNCERTAIN': 'Not enough evidence. Do not share your PIN.',
      'LIKELY GENUINE': 'No scam signs found. Still never share your PIN.'
    }[verdict];
    return { fraud, verdict, advice, trace, facts };
  }
}
root.InferenceEngine = InferenceEngine;
root.combineCF = combine;
if (typeof module !== 'undefined') module.exports = InferenceEngine;
})(typeof window !== 'undefined' ? window : globalThis);
