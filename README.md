# M-PESA Shield (COM 316, case study B2)

Run: `sh start.sh` then open http://localhost:8000 (double-clicking index.html will not work).
Test: `node test.js`

Files
- index.html, style.css: page
- js/NLPEngine.js: tokens, part-of-speech tags, entities, intents, urgency, similarity
- js/InferenceEngine.js: forward chaining, conflict resolution, certainty factors
- js/components.js: A-Frame components (panels, phone, gauges)
- js/app.js: connects the page, engines and 3D scene
- js/icons.js: inline icons
- kb.json: lexicon and 34 rules
- presets.json: sample messages
- lib/aframe.min.js: A-Frame 1.6.0 (third party)
