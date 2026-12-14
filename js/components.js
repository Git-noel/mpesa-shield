/* components.js : custom A-Frame components (xai-panel, sms-phone, threat-gauge). Drawing only, no NLP or rules. */
(function () {
'use strict';
      function registerAFrameComponents() {
        if (typeof window.AFRAME === 'undefined' || typeof window.THREE === 'undefined') return;

        function createCanvasSurface(el, w, h, px = 360) {
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(w * px);
          canvas.height = Math.round(h * px);
          const texture = new THREE.CanvasTexture(canvas);
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.anisotropy = 8;
          const mesh = new THREE.Mesh(
            new THREE.PlaneGeometry(w, h),
            new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide })
          );
          el.setObject3D('surface', mesh);
          return { canvas, ctx: canvas.getContext('2d'), update() { texture.needsUpdate = true; } };
        }

        function drawPanel(surface, lines, { title = '', border = '#D6FB00', size = 34, center = false } = {}) {
          const { ctx, canvas } = surface;
          const W = canvas.width;
          const H = canvas.height;
          ctx.clearRect(0, 0, W, H);
          ctx.fillStyle = 'rgba(0, 40, 46, 0.94)';
          ctx.fillRect(0, 0, W, H);
          ctx.strokeStyle = border;
          ctx.lineWidth = 7;
          ctx.strokeRect(3.5, 3.5, W - 7, H - 7);
          ctx.textBaseline = 'top';
          ctx.textAlign = center ? 'center' : 'left';

          let top = center ? Math.round((H - size) / 2) - 4 : 24;
          const xPos = center ? W / 2 : 28;
          if (title) {
            ctx.fillStyle = border;
            ctx.font = 'bold 34px "Open Sans", Inter, system-ui, sans-serif';
            ctx.fillText(title, xPos, top);
            top += 54;
          }

          const maxWidth = W - 56;
          const layout = fs => {
            const rows = [];
            for (const line of lines) {
              ctx.font = `${line.bold ? 'bold ' : ''}${fs}px "Open Sans", Inter, system-ui, sans-serif`;
              let row = '';
              for (const word of String(line.text).split(' ')) {
                const next = row ? row + ' ' + word : word;
                if (ctx.measureText(next).width > maxWidth && row) {
                  rows.push({ ...line, text: row });
                  row = '  ' + word;
                } else {
                  row = next;
                }
              }
              rows.push({ ...line, text: row });
            }
            return rows;
          };

          let fs = size;
          let rows = layout(fs);
          while (fs > 18 && top + rows.length * fs * 1.32 > H - 18) {
            rows = layout(--fs);
          }

          for (const r of rows) {
            ctx.font = `${r.bold ? 'bold ' : ''}${fs}px "Open Sans", Inter, system-ui, sans-serif`;
            ctx.fillStyle = r.color || '#F2FFD6';
            ctx.fillText(r.text, xPos, top);
            top += fs * 1.32;
          }
          surface.update();
        }

        if (!AFRAME.components['xai-panel']) {
          AFRAME.registerComponent('xai-panel', {
            schema: { w: { default: 2.16 }, h: { default: 1.08 } },
            init: function () {
              this.surface = createCanvasSurface(this.el, this.data.w, this.data.h);
            },
            show: function (lines, opts) {
              if (!this.surface) this.surface = createCanvasSurface(this.el, this.data.w, this.data.h);
              drawPanel(this.surface, lines, opts);
            }
          });
        }

        if (!AFRAME.components['sms-phone']) {
          AFRAME.registerComponent('sms-phone', {
            init: function () {
              this.group = new THREE.Group();
              this.el.object3D.add(this.group);

              const bodyGeom = new THREE.BoxGeometry(1.16, 1.74, 0.08);
              this.bodyMat = new THREE.MeshStandardMaterial({
                color: 0x032026,
                roughness: 0.25,
                metalness: 0.65
              });
              this.bodyMesh = new THREE.Mesh(bodyGeom, this.bodyMat);
              this.edgeMat = new THREE.LineBasicMaterial({ color: 0xFF5449, transparent: true, opacity: 0.9 });
              this.bodyMesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(bodyGeom), this.edgeMat));
              this.group.add(this.bodyMesh);

              const notch = new THREE.Mesh(
                new THREE.BoxGeometry(0.24, 0.032, 0.012),
                new THREE.MeshStandardMaterial({ color: 0x0A353D, roughness: 0.3, metalness: 0.5 })
              );
              notch.position.set(0, 0.80, 0.044);
              this.group.add(notch);

              this.screen = createCanvasSurface(
                { setObject3D: (_name, mesh) => { mesh.position.set(0, 0, 0.043); this.group.add(mesh); } },
                1.06,
                1.60,
                520
              );

              this.targetColor = new THREE.Color(0xFF5449);
              this.tilt = 0.12;
              this.clock = 0;
            },
            show: function (sender, senderKind, body, flaggedWords, verdict, scoreVal, hexColor, tilt) {
              this.targetColor.set(hexColor);
              this.tilt = tilt * 0.22;
              const verdictLight = document.getElementById('af-verdict-light');
              if (verdictLight) verdictLight.setAttribute('color', hexColor);

              const { ctx, canvas } = this.screen;
              const W = canvas.width;
              const H = canvas.height;
              const isThreat = verdict === 'FRAUD' || verdict === 'SUSPICIOUS';
              const flagSet = new Set(flaggedWords.map(w => w.toLowerCase().replace(/[^a-z0-9]/g, '')));

              ctx.clearRect(0, 0, W, H);
              ctx.fillStyle = '#01191E';
              ctx.fillRect(0, 0, W, H);

              // Subtle top header bar
              ctx.fillStyle = isThreat ? 'rgba(255, 59, 48, 0.16)' : 'rgba(214, 251, 0, 0.10)';
              ctx.fillRect(0, 0, W, 118);
              ctx.strokeStyle = isThreat ? '#FF5449' : hexColor;
              ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.moveTo(0, 118);
              ctx.lineTo(W, 118);
              ctx.stroke();

              ctx.textBaseline = 'top';
              ctx.textAlign = 'left';
              ctx.fillStyle = '#D6FB00';
              ctx.font = 'bold 20px "Open Sans", Inter, system-ui, sans-serif';
              ctx.fillText('M-PESA SHIELD · SMS', 24, 34);

              ctx.fillStyle = isThreat ? '#FF4D4D' : hexColor;
              ctx.textAlign = 'right';
              ctx.fillText(verdict, W - 24, 34);

              ctx.textAlign = 'left';
              ctx.fillStyle = '#B8E0D2';
              ctx.font = 'bold 24px "Open Sans", Inter, system-ui, sans-serif';
              ctx.fillText(`From: ${(sender || 'Unknown').slice(0, 16)} (${senderKind})`, 24, 72);

              // SMS Bubble background
              const bx = 20, by = 142, bw = W - 40, bh = H - 260;
              ctx.fillStyle = 'rgba(0, 40, 46, 0.92)';
              ctx.fillRect(bx, by, bw, bh);
              ctx.strokeStyle = isThreat ? 'rgba(255, 84, 73, 0.7)' : 'rgba(214, 251, 0, 0.35)';
              ctx.lineWidth = 3;
              ctx.strokeRect(bx, by, bw, bh);

              // Render SMS words with glowing crimson highlight on suspicious words
              const words = (body || 'Enter an SMS message...').split(/\s+/).filter(Boolean);
              let fs = 29;
              const padX = 18;
              const maxLineW = bw - padX * 2;

              const measureLines = fontSize => {
                ctx.font = `${fontSize}px "Open Sans", Inter, system-ui, sans-serif`;
                const lines = [];
                let line = [];
                let lineW = 0;
                const spaceW = ctx.measureText(' ').width + 6;
                for (const word of words) {
                  const clean = word.toLowerCase().replace(/[^a-z0-9]/g, '');
                  const flagged = isThreat && clean && flagSet.has(clean);
                  ctx.font = `${flagged ? 'bold ' : ''}${fontSize}px "Open Sans", Inter, system-ui, sans-serif`;
                  const ww = ctx.measureText(word).width + (flagged ? 14 : 0);
                  if (line.length && lineW + spaceW + ww > maxLineW) {
                    lines.push(line);
                    line = [{ word, flagged, w: ww }];
                    lineW = ww;
                  } else {
                    line.push({ word, flagged, w: ww });
                    lineW += (line.length > 1 ? spaceW : 0) + ww;
                  }
                }
                if (line.length) lines.push(line);
                return lines;
              };

              let lines = measureLines(fs);
              while (fs > 17 && lines.length * fs * 1.55 > bh - 36) {
                lines = measureLines(--fs);
              }

              let cy = by + 22;
              const lineH = fs * 1.55;
              for (const line of lines) {
                if (cy + fs > by + bh - 12) break;
                let cx = bx + padX;
                ctx.font = `${fs}px "Open Sans", Inter, system-ui, sans-serif`;
                const spaceW = ctx.measureText(' ').width + 4;
                for (const item of line) {
                  ctx.font = `${item.flagged ? 'bold ' : ''}${fs}px "Open Sans", Inter, system-ui, sans-serif`;
                  if (item.flagged) {
                    ctx.save();
                    ctx.shadowColor = '#FF3B30';
                    ctx.shadowBlur = 16;
                    ctx.fillStyle = 'rgba(255, 59, 48, 0.36)';
                    ctx.fillRect(cx - 4, cy - 3, item.w - 4, fs + 8);
                    ctx.strokeStyle = '#FF5449';
                    ctx.lineWidth = 2;
                    ctx.strokeRect(cx - 4, cy - 3, item.w - 4, fs + 8);
                    ctx.fillStyle = '#FFE4E1';
                    ctx.fillText(item.word, cx + 2, cy);
                    ctx.restore();
                  } else {
                    ctx.fillStyle = '#F2FFD6';
                    ctx.fillText(item.word, cx, cy);
                  }
                  cx += item.w + spaceW;
                }
                cy += lineH;
              }

              // Bottom status strip on phone screen
              const fy = H - 96;
              ctx.fillStyle = isThreat ? 'rgba(255, 59, 48, 0.22)' : 'rgba(214, 251, 0, 0.14)';
              ctx.fillRect(20, fy, W - 40, 72);
              ctx.strokeStyle = isThreat ? '#FF3B30' : hexColor;
              ctx.lineWidth = 2.5;
              ctx.strokeRect(20, fy, W - 40, 72);

              ctx.textAlign = 'center';
              ctx.fillStyle = isThreat ? '#FF6961' : '#D6FB00';
              ctx.font = 'bold 21px "Open Sans", Inter, system-ui, sans-serif';
              const footerMsg = isThreat
                ? `CRIMSON ALERT · ${flaggedWords.length || 1} THREAT TRIGGERS`
                : `NO THREAT FOUND · SCORE ${scoreVal}/100`;
              ctx.fillText(footerMsg, W / 2, fy + 24);

              this.screen.update();
            },
            tick: function (_t, dt) {
              this.clock += (dt || 16) * 0.001;
              this.edgeMat.color.lerp(this.targetColor, 0.08);
              this.group.rotation.y = Math.sin(this.clock * 0.85) * 0.08;
              this.group.rotation.x += (this.tilt - this.group.rotation.x) * 0.08;
            }
          });
        }

        if (!AFRAME.components['threat-gauge']) {
          AFRAME.registerComponent('threat-gauge', {
            schema: { label: { default: 'METRIC' } },
            init: function () {
              this.group = new THREE.Group();
              this.el.object3D.add(this.group);

              // 3D metallic bezel ring
              this.bezelMat = new THREE.MeshStandardMaterial({
                color: 0x1E6A75,
                roughness: 0.28,
                metalness: 0.65
              });
              const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.014, 12, 48), this.bezelMat);
              bezel.position.set(0, 0.055, 0.01);
              this.group.add(bezel);

              this.dial = createCanvasSurface(
                { setObject3D: (_name, mesh) => { mesh.position.set(0, 0, 0); this.group.add(mesh); } },
                0.76,
                0.76,
                420
              );

              this.currentVal = 0;
              this.targetVal = 0;
              this.hasShown = false;
              this.hexColor = '#FF5449';
              this.drawDial();
            },
            show: function (pct, hexColor) {
              this.targetVal = Math.max(0, Math.min(100, pct));
              if (!this.hasShown) {
                this.currentVal = this.targetVal;
                this.hasShown = true;
              }
              this.hexColor = hexColor;
              this.bezelMat.color.set(hexColor);
              this.drawDial();
            },
            drawDial: function () {
              const { ctx, canvas } = this.dial;
              const W = canvas.width;
              const H = canvas.height;
              const cx = W / 2;
              const cy = H / 2 - 24;
              const r = W * 0.29;
              const val = Math.round(this.currentVal);

              ctx.clearRect(0, 0, W, H);

              // Dark backing circle
              ctx.beginPath();
              ctx.arc(cx, cy, r + 16, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(0, 32, 38, 0.94)';
              ctx.fill();

              // Background arc track (240 degrees)
              const startA = Math.PI * 0.82;
              const totalA = Math.PI * 1.36;
              ctx.beginPath();
              ctx.arc(cx, cy, r, startA, startA + totalA);
              ctx.strokeStyle = 'rgba(30, 106, 117, 0.45)';
              ctx.lineWidth = 18;
              ctx.lineCap = 'round';
              ctx.stroke();

              // Active value arc
              if (val > 0) {
                ctx.save();
                ctx.beginPath();
                ctx.arc(cx, cy, r, startA, startA + totalA * (val / 100));
                ctx.strokeStyle = this.hexColor;
                ctx.shadowColor = this.hexColor;
                ctx.shadowBlur = 14;
                ctx.lineWidth = 18;
                ctx.lineCap = 'round';
                ctx.stroke();
                ctx.restore();
              }

              // Numeric readout
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillStyle = '#F2FFD6';
              ctx.font = 'bold 52px "Open Sans", Inter, system-ui, sans-serif';
              ctx.fillText(`${val}%`, cx, cy - 2);

              // Bottom label cleanly below bezel ring
              ctx.fillStyle = this.hexColor;
              ctx.font = 'bold 23px "Open Sans", Inter, system-ui, sans-serif';
              ctx.fillText(this.data.label, cx, H - 18);

              this.dial.update();
            },
            tick: function () {
              if (Math.abs(this.targetVal - this.currentVal) > 0.4) {
                this.currentVal += (this.targetVal - this.currentVal) * 0.14;
                this.drawDial();
              } else if (this.currentVal !== this.targetVal) {
                this.currentVal = this.targetVal;
                this.drawDial();
              }
            }
          });
        }
      }
registerAFrameComponents();
})();
