/* NLPEngine.js : text -> tokens, entities and facts. No DOM, no A-Frame, no cloud APIs. */
(function (root) {
'use strict';

const PREFIXES = ['usiwahi','usi','uta','ume','uli','nita','nime','nili','tume','tuta','ime','ina','ita','ali','ana','ata','wame','una','ni','tu','ku','ki','na','m','u','a','i'];

class NLPEngine {
  constructor(kb) {
    this.lex = kb.lexicon;
    this.stop = new Set(this.lex.stopWords);
    this.negators = new Set(this.lex.negators);
    this.phrases = {};
    for (const [intent, list] of Object.entries(this.lex.intents)) this.phrases[intent] = list.map(p => this.terms(p));
    this.urgent = Object.entries(this.lex.urgency).map(([p, w]) => ({ text: p, seq: this.terms(p, true), weight: w }));
    this.buildTfidf(this.lex.corpus);
  }

  /* 1. Tokenisation */
  tokenize(text) {
    return (text.toLowerCase().replace(/’/g, "'").replace(/m-pesa/g, 'mpesa').replace(/\b(ksh|kes)\.?(?=\d)/g, '$1 ')
      .match(/\*+[\d*]+#|\d+(?:[,.]\d+)*(?![a-z0-9])|[a-z0-9]+(?:['\/][a-z0-9]+)*/g)) || [];
  }

  /* 2. Stemming: Kiswahili affixes (known roots only), then light English suffixes */
  stem(word) {
    let w = this.lex.normalise[word] || word;
    for (const root of this.lex.swahiliRoots) {
      const at = w.indexOf(root);
      if (at < 0) continue;
      let head = w.slice(0, at), negated = false;
      while (head) {
        const p = PREFIXES.find(x => head.startsWith(x));
        if (!p) break;
        if (p.startsWith('usi')) negated = true;
        head = head.slice(p.length);
      }
      if (!head && w.length - at - root.length <= 4) return { stem: root, negated };
    }
    if (w.length > 4) w = w.replace(/(ing|ed|es|ly)$/, '');
    if (w.length > 3) w = w.replace(/([^s])s$/, '$1');
    if (w.length > 3) w = w.replace(/e$/, '');
    return { stem: w, negated: false };
  }

  /* Part-of-speech tagging: lexicon look-up, then Kiswahili roots, suffix rules and capitals. NOUN is the default. */
  posTag(t, text) {
    if (t.tag === 'USSD') return 'SYM';
    if (t.tag === 'NUM') return 'NUM';
    for (const [pos, words] of Object.entries(this.lex.pos)) if (words.includes(t.raw)) return pos;
    if (this.negators.has(t.raw)) return 'PART';
    if (this.lex.swahiliRoots.includes(t.stem)) return 'VERB';
    if (/\d/.test(t.raw)) return 'PROPN';
    if (/ly$/.test(t.raw)) return 'ADV';
    if (/(ing|ed)$/.test(t.raw)) return 'VERB';
    if (/(ous|ful|able|ive)$/.test(t.raw)) return 'ADJ';
    if ((text.match(/(?<=[A-Za-z,] )[A-Z][A-Za-z']*/g) || []).some(w => w.toLowerCase() === t.raw)) return 'PROPN';
    return 'NOUN';
  }

  analyseTokens(text) {
    return this.tokenize(text).map(raw => {
      const s = this.stem(raw);
      const tag = /^\*.*#$/.test(raw) ? 'USSD' : /^\d[\d,.]*$/.test(raw) ? 'NUM' :
        this.negators.has(raw) ? 'NEG' : this.stop.has(raw) ? 'STOP' : 'WORD';
      return { raw, stem: s.stem, negPrefix: s.negated, tag };
    });
  }

  /* Phrase -> stemmed, stop-word-free sequence (same treatment as the message) */
  terms(phrase, keepStops) {
    return this.analyseTokens(phrase).filter(t => keepStops || t.tag !== 'STOP').map(t => t.stem);
  }

  /* 3. N-grams */
  ngrams(stems, n) {
    const out = [];
    for (let i = 0; i + n <= stems.length; i++) out.push(stems.slice(i, i + n).join(' '));
    return out;
  }
  features(text) {
    const s = this.terms(text);
    return [...s, ...this.ngrams(s, 2), ...this.ngrams(s, 3)];
  }

  /* 4. TF-IDF + cosine similarity against example scam and genuine messages */
  buildTfidf(corpus) {
    const docs = [];
    for (const [label, list] of Object.entries(corpus)) list.forEach(t => docs.push({ label, feats: this.features(t) }));
    const df = {};
    docs.forEach(d => new Set(d.feats).forEach(f => { df[f] = (df[f] || 0) + 1; }));
    this.idf = f => Math.log((docs.length + 1) / ((df[f] || 0) + 1)) + 1;
    this.docs = docs.map(d => ({ label: d.label, vec: this.vector(d.feats) }));
  }
  vector(feats) {
    const v = new Map();
    feats.forEach(f => v.set(f, (v.get(f) || 0) + this.idf(f)));
    const len = Math.hypot(...v.values()) || 1;
    v.forEach((x, k) => v.set(k, x / len));
    return v;
  }
  similarity(text) {
    const q = this.vector(this.features(text)), best = { scam: 0, legit: 0 };
    for (const d of this.docs) {
      let dot = 0;
      q.forEach((x, k) => { dot += x * (d.vec.get(k) || 0); });
      best[d.label] = Math.max(best[d.label], dot);
    }
    return best;
  }

  /* 5. Named Entity Recognition (regular expressions) */
  entities(text) {
    const found = [];
    const grab = (type, re, group = 0) => { for (const m of text.matchAll(re)) found.push({ type, value: m[group].trim() }); };
    grab('TXN_CODE', /\b(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{10}\b/g);
    grab('PHONE', /(?<![\w])(?:\+?254|0)[ -]?[17]\d{2}[ -]?\d{3}[ -]?\d{3}(?!\d)/g);
    grab('PAYBILL_TILL', /\b(?:paybill|pay bill|till|business)\s*(?:number|no\.?|namba)?\s*:?\s*(\d{5,7})\b/gi, 1);
    grab('USSD', /\*{1,2}[\d*]{2,}#/g);
    grab('URL', /\b(?:https?:\/\/|www\.)\S+|\b[\w-]+\.(?:com|co\.ke|net|info|xyz|link|ly|tk|site)\b(?:\/\S*)?/gi);
    grab('AMOUNT', /\b(?:ksh|kes|sh)\.?\s?\d[\d,]*(?:\.\d{2})?/gi);
    return found;
  }

  senderType(sender) {
    const s = sender.trim().toUpperCase();
    if (this.lex.officialSenders.includes(s)) return 'official';
    return /^(\+?254|0)[17]\d{8}$/.test(s.replace(/[ -]/g, '')) ? 'personal' : 'unknown';
  }

  /* Phrase search with NegEx-style negation: a negator up to 3 tokens before cancels the hit */
  findPhrase(tokens, seq) {
    const hits = [];
    for (let i = 0; i + seq.length <= tokens.length; i++) {
      if (!seq.every((s, k) => tokens[i + k].stem === s)) continue;
      const before = tokens.slice(Math.max(0, i - 3), i);
      const negated = tokens[i].negPrefix || before.some(t => t.tag === 'NEG');
      hits.push({ start: i, length: seq.length, negated });
    }
    return hits;
  }

  analyse(message, sender) {
    const tokens = this.analyseTokens(message);
    const content = tokens.filter(t => t.tag !== 'STOP');
    const facts = {}, matches = [];
    const assert = (name, cf = 1) => { facts[name] = Math.max(facts[name] || 0, cf); };
    const mark = (seq, hit, label) => content.slice(hit.start, hit.start + seq.length).forEach(t => { t.flag = label; });

    for (const [intent, seqs] of Object.entries(this.phrases)) {
      for (const seq of seqs) for (const hit of this.findPhrase(content, seq)) {
        const phrase = content.slice(hit.start, hit.start + hit.length).map(t => t.raw).join(' ');
        matches.push({ intent, phrase, negated: hit.negated });
        assert((hit.negated ? 'negated_' : 'intent_') + intent);
        if (!hit.negated) mark(seq, hit, intent);
      }
    }

    /* Urgency: fuzzy score built from weighted cues (probabilistic OR) */
    let urgency = 0;
    for (const u of this.urgent) {
      const hits = this.findPhrase(tokens, u.seq).filter(h => !h.negated);
      if (!hits.length) continue;
      urgency += u.weight * (1 - urgency);
      matches.push({ intent: 'urgency', phrase: u.text, negated: false });
      hits.forEach(h => tokens.slice(h.start, h.start + h.length).forEach(t => { t.flag = 'urgency'; }));
    }
    const fuzzy = {
      low: Math.max(0, Math.min(1, (0.45 - urgency) / 0.25)),
      medium: Math.max(0, 1 - Math.abs(urgency - 0.45) / 0.25),
      high: Math.max(0, Math.min(1, (urgency - 0.4) / 0.2))
    };
    if (fuzzy.medium > 0) assert('urgency_medium', fuzzy.medium);
    if (fuzzy.high > 0) assert('urgency_high', fuzzy.high);

    /* Request patterns held in the knowledge base (money requests and cover stories) */
    for (const [name, list] of Object.entries(this.lex.requestPatterns)) {
      for (const p of list) for (const m of message.matchAll(new RegExp(p, 'gi'))) {
        const before = message.slice(0, m.index).toLowerCase().split(/[^a-z']+/).filter(Boolean).slice(-3);
        if (before.some(w => this.negators.has(w))) continue;
        assert(name);
        matches.push({ intent: name, phrase: m[0], negated: false });
        const words = new Set(this.tokenize(m[0]));
        tokens.forEach(t => { if (words.has(t.raw) && t.tag !== 'STOP' && !t.flag) t.flag = name; });
      }
    }
    tokens.forEach(t => { t.pos = this.posTag(t, message); });

    const entities = this.entities(message);
    const types = { TXN_CODE: 'has_txcode', PHONE: 'has_phone', PAYBILL_TILL: 'has_paybill', USSD: 'has_ussd', URL: 'has_url', AMOUNT: 'has_amount' };
    entities.forEach(e => assert(types[e.type]));
    if (entities.some(e => e.type === 'USSD' && /^\*{1,2}(21|401|61|62|67)\*/.test(e.value))) assert('ussd_forwarding');

    const senderKind = this.senderType(sender);
    assert('sender_' + senderKind);
    if (/m-?pesa|safaricom|fuliza/i.test(message)) assert('claims_mpesa');
    if (/balance|salio/i.test(message)) assert('has_balance');

    const sim = this.similarity(message);
    if (sim.scam >= 0.18 && sim.scam > sim.legit) assert('similar_scam', Math.min(1, sim.scam * 2));
    if (sim.legit >= 0.18 && sim.legit > sim.scam) assert('similar_legit', Math.min(1, sim.legit * 2));

    const stems = content.map(t => t.stem);
    return { tokens, entities, matches, facts, urgency, fuzzy, similarity: sim, senderKind,
      bigrams: this.ngrams(stems, 2), trigrams: this.ngrams(stems, 3) };
  }
}
root.NLPEngine = NLPEngine;
if (typeof module !== 'undefined') module.exports = NLPEngine;
})(typeof window !== 'undefined' ? window : globalThis);
