/* app.js : connects the page, the two engines and the 3D components. */
    (function () {
      'use strict';

      const THEMES = {
        'FRAUD': {
          key: 'fraud',
          icon: 'gpp_bad',
          text: 'text-fraud',
          badge: 'bg-fraud-container text-on-fraud-container border-fraud',
          cssHex: '#FF897D',
          speed: 2.2,
          tilt: 0.32
        },
        'SUSPICIOUS': {
          key: 'suspicious',
          icon: 'warning',
          text: 'text-suspicious',
          badge: 'bg-suspicious-container text-on-suspicious-container border-suspicious',
          cssHex: '#FBBF24',
          speed: 1.5,
          tilt: 0.20
        },
        'UNCERTAIN': {
          key: 'uncertain',
          icon: 'help',
          text: 'text-uncertain',
          badge: 'bg-uncertain-container text-on-uncertain-container border-uncertain',
          cssHex: '#8CE8F0',
          speed: 1.1,
          tilt: 0.12
        },
        'LIKELY GENUINE': {
          key: 'genuine',
          icon: 'verified_user',
          text: 'text-genuine',
          badge: 'bg-genuine-container text-on-genuine-container border-genuine',
          cssHex: '#D6FB00',
          speed: 0.6,
          tilt: 0.04
        }
      };

      let nlp = null;
      let engine = null;
      let presets = [];

      const score = cf => Math.round((cf + 1) * 50);
      const signed = x => (x >= 0 ? '+' : '') + x.toFixed(2);

      function escapeHtml(str) {
        return String(str)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
      }

      function highlightMessage(text, a) {
        const flags = new Map(a.tokens.filter(t => t.flag).map(t => [t.raw, t.flag]));
        return text.split(/(\s+)/).map(word => {
          if (!word.trim()) return word;
          const hit = nlp.tokenize(word).find(t => flags.has(t));
          if (hit) {
            const flag = flags.get(hit);
            const cls = flag === 'urgency'
              ? 'px-1 py-0.5 bg-suspicious-container text-on-suspicious-container border-b-2 border-suspicious rounded-sm font-medium'
              : 'px-1 py-0.5 bg-fraud-container text-on-fraud-container border-b-2 border-fraud rounded-sm font-medium';
            return `<mark class="${cls}">${escapeHtml(word)}</mark>`;
          }
          const isEntity = a.entities.some(e =>
            e.value.split(/\s+/).some(part => part.length > 3 && word.includes(part))
          );
          if (isEntity) {
            return `<mark class="px-1 py-0.5 bg-genuine-container text-on-genuine-container border-b-2 border-genuine rounded-sm font-medium">${escapeHtml(word)}</mark>`;
          }
          return escapeHtml(word);
        }).join('');
      }

      function renderTextBreakdown(body, a) {
        const highlightEl = document.getElementById('highlighted-message');
        const tokenEl = document.getElementById('token-breakdown');
        const countEl = document.getElementById('token-count-label');

        highlightEl.innerHTML = body
          ? highlightMessage(body, a)
          : '<span class="text-on-surface-variant">Enter an SMS message above to inspect tokens.</span>';

        countEl.textContent = `${a.tokens.length} TOKENS · ${a.bigrams.length} BIGRAMS · ${a.trigrams.length} TRIGRAMS`;

        tokenEl.innerHTML = a.tokens.map(t => {
          const label = t.stem === t.raw ? t.raw : `${t.raw} → ${t.stem}`;
          let chipClass = 'bg-surface-container-low text-on-surface-variant border-outline-variant';
          if (t.flag === 'urgency') {
            chipClass = 'bg-suspicious-container text-on-suspicious-container border-suspicious';
          } else if (t.flag) {
            chipClass = 'bg-fraud-container text-on-fraud-container border-fraud';
          } else if (t.tag === 'USSD' || t.tag === 'NUM') {
            chipClass = 'bg-surface-container-high text-on-surface border-primary/50';
          }

          return `<span class="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs border rounded-full font-body text-body-md ${chipClass}">
            <span>${escapeHtml(label)}</span>
            <span class="font-label text-label-sm">${escapeHtml(t.flag ? `${t.pos} · ${t.flag}` : t.tag === 'STOP' ? `${t.pos} · stop` : t.pos)}</span>
          </span>`;
        }).join('');
      }

      function renderEntities(a) {
        const listEl = document.getElementById('extracted-entities-list');
        const countEl = document.getElementById('entity-count-label');

        const byType = type => a.entities.filter(e => e.type === type).map(e => e.value);
        const items = [
          { label: 'Transaction Codes', values: byType('TXN_CODE'), icon: 'receipt_long' },
          { label: 'Phone Numbers', values: byType('PHONE'), icon: 'call' },
          { label: 'KES Amounts', values: byType('AMOUNT'), icon: 'payments' },
          { label: 'USSD / URLs / Till', values: [...byType('USSD'), ...byType('URL'), ...byType('PAYBILL_TILL')], icon: 'link' }
        ];

        const totalFound = a.entities.length;
        countEl.textContent = `${totalFound} ENTITIES · SENDER: ${a.senderKind.toUpperCase()}`;

        listEl.innerHTML = items.map(item => {
          const hasValues = item.values.length > 0;
          const valMarkup = hasValues
            ? item.values.map(v => `<span class="inline-block px-gutter-sm py-gutter-xs bg-surface border border-outline-variant rounded-full font-body text-body-md text-on-surface">${escapeHtml(v)}</span>`).join(' ')
            : `<span class="font-body text-body-md text-on-surface-variant">None detected</span>`;

          return `<div class="bg-surface-container-low/80 border border-outline-variant rounded-md p-gutter-md flex flex-col justify-between gap-gutter-sm">
            <div class="flex items-center justify-between gap-gutter-sm">
              <div class="flex items-center gap-gutter-sm">
                <div class="w-8 h-8 rounded-full bg-surface-container-high flex items-center justify-center shrink-0">
                  <span class="material-symbols-outlined text-[16px] text-primary" aria-hidden="true">${item.icon}</span>
                </div>
                <span data-design-text-token="label-lg" class="font-body text-label-lg text-on-surface">${item.label}</span>
              </div>
              <span data-design-text-token="body-md" class="font-body text-body-md text-on-surface-variant tabular-nums">${item.values.length}</span>
            </div>
            <div class="flex flex-wrap gap-gutter-xs">${valMarkup}</div>
          </div>`;
        }).join('');
      }

      function renderRules(r) {
        const rowsEl = document.getElementById('rule-trace-rows');
        const summaryEl = document.getElementById('rule-summary-label');
        const confTag = document.getElementById('confidence-tag');

        if (confTag) confTag.textContent = `${r.trace.length} OF ${engine.rules.length} RULES`;
        summaryEl.textContent = `${r.trace.length} OF ${engine.rules.length} RULES FIRED · CF ${signed(r.fraud)}`;

        if (r.trace.length === 0) {
          rowsEl.innerHTML = '<div class="py-gutter-sm"><p data-design-text-token="body-md" class="font-body text-body-md text-on-surface-variant">No rules fired for this message.</p></div>';
          return;
        }

        rowsEl.innerHTML = r.trace.map(t => {
          const rule = engine.rules.find(x => x.id === t.id);
          const why = rule ? [...rule.if.all, ...rule.if.none.map(f => 'not ' + f)].join(' AND ') : '';
          let badgeClass = 'bg-suspicious-container text-on-suspicious-container border-suspicious';
          if (t.cf < 0) badgeClass = 'bg-genuine-container text-on-genuine-container border-genuine';
          else if (t.then === 'fraud') badgeClass = 'bg-fraud-container text-on-fraud-container border-fraud';

          return `<div class="py-gutter-sm grid grid-cols-1 md:grid-cols-12 gap-gutter-sm items-center">
            <div class="md:col-span-4 flex items-center gap-gutter-sm">
              <span class="shrink-0 whitespace-nowrap font-body text-body-md px-gutter-sm py-gutter-xs bg-surface-container-low border border-outline-variant rounded-full text-on-surface">${escapeHtml(t.id)}</span>
              <span data-design-text-token="label-lg" class="font-body text-label-lg text-on-surface">${escapeHtml(t.name)}</span>
            </div>
            <div class="md:col-span-6">
              <p data-design-text-token="body-md" class="font-body text-body-md text-on-surface-variant">IF ${escapeHtml(why)} → ${escapeHtml(t.then)}</p>
            </div>
            <div class="md:col-span-2 flex md:justify-end">
              <span class="shrink-0 whitespace-nowrap inline-flex items-center px-gutter-md py-gutter-xs border rounded-full font-body text-body-md tabular-nums ${badgeClass}">${signed(t.cf)} CF</span>
            </div>
          </div>`;
        }).join('');
      }

      // A-Frame 3D Risk-Radar Scene & Floating Reasoning Panels
      const aframeState = {
        rotX: 4,
        rotY: 0,
        tiltDeg: 18
      };


      function initAFrameShield() {
        const container = document.getElementById('aframe-shield-container');
        const worldRig = document.getElementById('af-world-rig');
        const fallback = document.getElementById('three-fallback');

        if (typeof window.AFRAME === 'undefined' || !container || !worldRig) {
          if (container) container.hidden = true;
          if (fallback) fallback.hidden = false;
          return;
        }

        let isDragging = false;
        let prevX = 0;
        let prevY = 0;

        container.addEventListener('pointerdown', e => {
          isDragging = true;
          prevX = e.clientX;
          prevY = e.clientY;
        });
        window.addEventListener('pointerup', () => { isDragging = false; });
        window.addEventListener('pointermove', e => {
          if (!isDragging) return;
          const dx = e.clientX - prevX;
          const dy = e.clientY - prevY;
          aframeState.rotY = Math.max(-45, Math.min(45, aframeState.rotY + dx * 0.25));
          aframeState.rotX = Math.max(-20, Math.min(28, aframeState.rotX + dy * 0.2));
          worldRig.setAttribute('rotation', `${aframeState.rotX} ${aframeState.rotY} 0`);
          prevX = e.clientX;
          prevY = e.clientY;
        });
      }

      function updateAFrameScene(a, r, theme, scoreVal) {
        const hexColor = theme.cssHex;
        const senderName = (document.getElementById('sms-sender-input').value || 'Unknown').slice(0, 18);
        const smsBody = (document.getElementById('sms-body-input').value || '').trim();
        const tokenTags = a.tokens.map(t => `${t.raw}/${t.pos}`).join('  ') || 'None';
        const senderTxt = `Sender: ${a.senderKind} | ${senderName}\n${tokenTags}`;
        const entityLines = a.entities.map(e => `${e.type}: ${e.value}`).join(' · ') || 'None detected';
        const entitiesTxt = `Sender: ${a.senderKind}\n${entityLines}`;
        const intents = [...new Set(a.matches.map(m => (m.negated ? 'NOT ' : '') + m.intent))].slice(0, 4).join(', ') || 'None';
        const allFlagged = a.tokens.filter(t => t.flag).map(t => t.raw);
        const flaggedList = allFlagged.slice(0, 6);
        const urgencyPct = Math.round(a.urgency * 100);
        const scamPct = Math.round(a.similarity.scam * 100);
        const nlpTxt = `Intents: ${intents}\nUrgency: ${urgencyPct}% · Scam sim: ${scamPct}%`;
        const chain = r.trace.map(t => `${t.id}(${signed(t.cf)})`).join(' → ') || 'None';
        const verdictTxt = `${r.verdict} (${scoreVal}/100) · CF ${signed(r.fraud)}\n${chain}`;

        // Update offline SVG fallback panels
        const fbInner = document.getElementById('fb-shield-inner');
        const fbLabel = document.getElementById('fb-core-label');
        if (fbInner) fbInner.setAttribute('fill', hexColor);
        if (fbLabel) fbLabel.textContent = `SCORE ${scoreVal}/100 · ${r.verdict}`;
        const fbSender = document.getElementById('fb-panel-sender');
        const fbEntities = document.getElementById('fb-panel-entities');
        const fbNlp = document.getElementById('fb-panel-nlp');
        const fbVerdict = document.getElementById('fb-panel-verdict');
        if (fbSender) fbSender.textContent = senderTxt.replace(/\n/g, ' · ');
        if (fbEntities) fbEntities.textContent = entitiesTxt.replace(/\n/g, ' · ');
        if (fbNlp) fbNlp.textContent = nlpTxt.replace(/\n/g, ' · ');
        if (fbVerdict) fbVerdict.textContent = verdictTxt.replace(/\n/g, ' · ');

        if (typeof window.AFRAME === 'undefined') return;

        const phoneRig = document.getElementById('af-phone-rig');
        if (phoneRig && phoneRig.components['sms-phone']) {
          phoneRig.components['sms-phone'].show(senderName, a.senderKind, smsBody, allFlagged, r.verdict, scoreVal, hexColor, theme.tilt);
        }

        const gaugeColor = pct => (pct >= 70 ? '#FF5449' : (pct >= 40 ? '#FFBA00' : '#4ADE80'));
        const gFraud = document.getElementById('af-gauge-fraud');
        if (gFraud && gFraud.components['threat-gauge']) {
          gFraud.components['threat-gauge'].show(scoreVal, hexColor);
        }
        const gUrgency = document.getElementById('af-gauge-urgency');
        if (gUrgency && gUrgency.components['threat-gauge']) {
          gUrgency.components['threat-gauge'].show(urgencyPct, gaugeColor(urgencyPct));
        }
        const gSim = document.getElementById('af-gauge-similarity');
        if (gSim && gSim.components['threat-gauge']) {
          gSim.components['threat-gauge'].show(scamPct, gaugeColor(scamPct));
        }

        const pill = document.getElementById('af-core-pill');
        if (pill && pill.components['xai-panel']) {
          pill.components['xai-panel'].show(
            [{ text: `SCORE ${scoreVal}/100 · ${r.verdict}`, bold: true, color: hexColor }],
            { border: hexColor, size: 36, center: true }
          );
        }

        const pSender = document.getElementById('af-panel-sender');
        if (pSender && pSender.components['xai-panel']) {
          pSender.components['xai-panel'].show(
            [
              { text: `Sender: ${a.senderKind} · ${senderName} (${a.tokens.length} tokens)`, bold: true },
              { text: tokenTags, color: '#D6FB00' }
            ],
            { title: 'TOKENS AND TAGS', border: '#D6FB00', size: 32 }
          );
        }

        const pEntities = document.getElementById('af-panel-entities');
        if (pEntities && pEntities.components['xai-panel']) {
          pEntities.components['xai-panel'].show(
            [
              { text: `Sender: ${a.senderKind} · Found: ${a.entities.length}`, bold: true },
              { text: entityLines }
            ],
            { title: 'EXTRACTED ENTITIES', border: '#ECFFB6', size: 32 }
          );
        }

        const hasCrimson = flaggedList.length > 0;
        const pNlp = document.getElementById('af-panel-nlp');
        if (pNlp && pNlp.components['xai-panel']) {
          pNlp.components['xai-panel'].show(
            [
              { text: hasCrimson ? `CRIMSON: ${flaggedList.join(', ')}` : `Intents: ${intents}`, bold: true, color: hasCrimson ? '#FF4D4D' : '#D6FB00' },
              { text: `Urgency: ${urgencyPct}% · Scam similarity: ${scamPct}%` }
            ],
            { title: 'INTENTS AND URGENCY', border: hasCrimson ? '#FF3B30' : '#D6FB00', size: 32 }
          );
        }

        const pVerdict = document.getElementById('af-panel-verdict');
        if (pVerdict && pVerdict.components['xai-panel']) {
          pVerdict.components['xai-panel'].show(
            [
              { text: `${r.verdict} (${scoreVal}/100) · CF ${signed(r.fraud)}`, bold: true, color: hexColor },
              { text: chain, color: '#D6FB00' }
            ],
            { title: 'FIRED RULE CHAIN', border: hexColor, size: 32 }
          );
        }
      }

      function updateInspector() {
        if (!nlp || !engine) return;

        const sender = document.getElementById('sms-sender-input').value.trim();
        const body = document.getElementById('sms-body-input').value.trim();
        const a = nlp.analyse(body, sender);
        const r = engine.run(a.facts);
        const theme = THEMES[r.verdict] || THEMES['UNCERTAIN'];
        const scoreVal = score(r.fraud);

        document.getElementById('risk-score-value').textContent = scoreVal;
        const headlineEl = document.getElementById('verdict-headline');
        headlineEl.textContent = r.verdict;
        headlineEl.className = `font-headline text-headline-lg ${theme.text}`;

        document.getElementById('verdict-advice').textContent = r.advice;
        document.getElementById('verdict-icon').textContent = theme.icon;
        document.getElementById('verdict-badge-text').textContent = r.verdict;
        document.getElementById('verdict-badge').className =
          `inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs border rounded-full font-label ${theme.badge}`;

        aframeState.tiltDeg = Math.round(theme.tilt * 57);
        updateAFrameScene(a, r, theme, scoreVal);
        document.getElementById('radar-telemetry').textContent =
          `A-FRAME 3D · ORBIT: ${theme.speed.toFixed(1)}x · TILT: ${aframeState.tiltDeg}° · STATE: ${r.verdict} (CF ${signed(r.fraud)})`;

        const updateBar = (idPrefix, val, isGenuineMetric) => {
          const pct = Math.round(val * 100);
          document.getElementById(`${idPrefix}-val`).textContent = `${pct}%`;
          const bar = document.getElementById(`${idPrefix}-bar`);
          bar.style.width = `${pct}%`;
          let barColor = 'bg-genuine';
          if (!isGenuineMetric) {
            barColor = pct >= 70 ? 'bg-fraud' : (pct >= 40 ? 'bg-suspicious' : 'bg-genuine');
          }
          bar.className = `h-full rounded-full transition-all duration-shield-transition ${barColor}`;
        };

        updateBar('stat-sender', a.urgency, false);
        updateBar('stat-language', a.similarity.scam, false);
        updateBar('stat-entity', a.similarity.legit, true);

        renderTextBreakdown(body, a);
        renderEntities(a);
        renderRules(r);

        document.querySelectorAll('.sample-btn').forEach((btn, idx) => {
          const preset = presets[idx];
          const isActive = preset && preset.text === body && preset.sender === sender;
          if (isActive) {
            btn.classList.remove('bg-surface/80', 'backdrop-blur-md', 'glass-panel', 'border-outline-variant');
            btn.classList.add('bg-surface-container-low', 'border-primary');
          } else {
            btn.classList.remove('bg-surface-container-low', 'border-primary');
            btn.classList.add('bg-surface/80', 'backdrop-blur-md', 'glass-panel', 'border-outline-variant');
          }
        });
      }

      function loadPreset(index) {
        if (!presets || !presets[index]) return;
        document.getElementById('sms-sender-input').value = presets[index].sender;
        document.getElementById('sms-body-input').value = presets[index].text;
        updateInspector();
      }

      function renderSampleButtons() {
        const grid = document.getElementById('sample-grid');
        grid.innerHTML = '';
        presets.forEach((p, i) => {
          const r = engine.run(nlp.analyse(p.text, p.sender).facts);
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'sample-btn text-left px-gutter-md py-gutter-sm bg-surface/80 backdrop-blur-md glass-panel border border-outline-variant rounded-md hover:border-primary transition-colors duration-state-change ease-state-change flex flex-col gap-0.5';
          btn.innerHTML = `
            <span class="font-body text-body-md text-on-surface-variant tabular-nums">${i + 1} · ${escapeHtml(r.verdict)} ${score(r.fraud)}</span>
            <span data-design-text-token="label-lg" class="font-body text-label-lg text-on-surface">${escapeHtml(p.label)}</span>
            <span class="font-mono text-mono-md text-on-surface-variant truncate">${escapeHtml(p.sender)}</span>
          `;
          btn.addEventListener('click', () => loadPreset(i));
          grid.appendChild(btn);
        });
      }

      async function boot() {
        initAFrameShield();
        let kb = null;
        let presetList = null;
        try {
          const fetchJson = path => fetch(path, { cache: 'no-store' }).then(res => {
            if (!res.ok) throw new Error(`Failed to load ${path}`);
            return res.json();
          });
          [kb, presetList] = await Promise.all([
            fetchJson('kb.json'),
            fetchJson('presets.json')
          ]);
        } catch (err) {
          kb = null; presetList = null;
        }

        if (kb && presetList) {
          nlp = new window.NLPEngine(kb);
          engine = new window.InferenceEngine(kb.rules);
          presets = presetList;
          renderSampleButtons();
          loadPreset(1);
          const sceneEl = document.getElementById('aframe-shield-scene');
          if (sceneEl && !sceneEl.hasLoaded) {
            sceneEl.addEventListener('loaded', () => updateInspector(), { once: true });
          }
        } else {
          document.getElementById('verdict-advice').textContent =
            'Could not load kb.json and presets.json. Run sh start.sh in this folder and open localhost:8000.';
        }
      }

      document.getElementById('sms-sender-input').addEventListener('input', updateInspector);
      document.getElementById('sms-body-input').addEventListener('input', updateInspector);
      document.getElementById('btn-analyze').addEventListener('click', updateInspector);
      document.getElementById('btn-reset-view').addEventListener('click', () => {
        aframeState.rotX = 4;
        aframeState.rotY = 0;
        const worldRig = document.getElementById('af-world-rig');
        if (worldRig) worldRig.setAttribute('rotation', '4 0 0');
      });
      document.addEventListener('keydown', e => {
        if (!/INPUT|TEXTAREA/.test(e.target.tagName) && /^[1-8]$/.test(e.key)) {
          loadPreset(Number(e.key) - 1);
        }
      });

      boot();
    })();
  
