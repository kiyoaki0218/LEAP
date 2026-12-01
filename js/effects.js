/* provides: 演出（紙吹雪の祝福・演出アニメーションの ON/OFF・コンボ効果音の音程計算）
   requires: なし（単体で動く。showToast は typeof ガード、localStorage / matchMedia は try で保護）
   note: クラシックスクリプト。トップレベルの宣言は index.html のインライン JS と共有される。
         index.html のインライン JS より先に読み込む。 */

    // ===== 演出アニメーション（紙吹雪）の ON/OFF =====
    // 未設定なら OS の「視差効果を減らす（prefers-reduced-motion）」に従う。
    // 設定画面のトグルで上書きする（"1" = ON / "0" = OFF）。
    const LEAP_MOTION_KEY = "LEAP_MOTION_V1";
    let leapConfettiEl = null;
    let leapConfettiRaf = 0;

    function prefersReducedMotion() {
      try { return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; }
    }

    function isMotionEnabled() {
      try {
        const stored = localStorage.getItem(LEAP_MOTION_KEY);
        if (stored === "0") return false;
        if (stored === "1") return true;
      } catch (e) {}
      return !prefersReducedMotion();
    }

    // 演出 OFF のときは CSS アニメーションも止める（html.leap-motion-off）
    function applyMotionClass() {
      try {
        if (document && document.documentElement) document.documentElement.classList.toggle("leap-motion-off", !isMotionEnabled());
      } catch (e) {}
    }

    function syncMotionToggleUi() {
      const on = isMotionEnabled();
      const icon = document.getElementById("motion-toggle-icon");
      const label = document.getElementById("motion-toggle-label");
      const btn = document.getElementById("btn-motion-toggle");
      if (icon) icon.textContent = on ? "💫" : "🌙";
      if (label) label.textContent = on ? "演出アニメーション ON" : "演出アニメーション OFF";
      if (btn) btn.setAttribute("aria-pressed", on ? "true" : "false");
      applyMotionClass();
    }

    function toggleMotionEffects() {
      const next = !isMotionEnabled();
      try { localStorage.setItem(LEAP_MOTION_KEY, next ? "1" : "0"); } catch (e) {}
      syncMotionToggleUi();
      if (typeof showToast === "function") {
        showToast(next ? "💫 演出アニメーション ON" : "🌙 演出アニメーション OFF（紙吹雪を止めます）");
      }
    }

    // 連続正解のコンボ数から効果音の周波数を決める（半音ずつ上昇・12コンボで頭打ち）
    function comboFeedbackFrequency(combo, base) {
      const step = Math.max(0, Math.min(12, Math.floor(Number(combo) || 0)));
      const root = Number(base) > 0 ? Number(base) : 880;
      return root * Math.pow(2, step / 12);
    }

    // ===== 紙吹雪 =====
    // options: { count, duration, colors, originY }
    //   count    : 粒の数（既定 80 / 上限 180）
    //   duration : 表示ミリ秒（既定 1600 / 400〜4000）
    //   colors   : 色の配列
    //   originY  : 飛び出す高さ（画面高さに対する 0〜1。既定 0.38）
    // 演出 OFF・タブ非表示・DOM なしでは何もしない。
    function launchConfetti(options) {
      const opts = options || {};
      if (typeof document === "undefined" || !document.body) return false;
      if (!isMotionEnabled() || document.hidden) return false;
      const count = Math.max(1, Math.min(180, Math.round(Number(opts.count) || 80)));
      const durationMs = Math.max(400, Math.min(4000, Math.round(Number(opts.duration) || 1600)));
      const colors = (Array.isArray(opts.colors) && opts.colors.length)
        ? opts.colors
        : ["#f59e0b", "#10b981", "#3b82f6", "#ec4899", "#8b5cf6"];

      if (leapConfettiEl) {
        try { cancelAnimationFrame(leapConfettiRaf); } catch (e) {}
        try { leapConfettiEl.remove(); } catch (e) {}
        leapConfettiEl = null;
      }

      const canvas = document.createElement("canvas");
      canvas.setAttribute("aria-hidden", "true");
      canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:40;";
      document.body.appendChild(canvas);
      const ctx = canvas.getContext ? canvas.getContext("2d") : null;
      if (!ctx) { canvas.remove(); return false; }
      leapConfettiEl = canvas;

      const dpr = Math.min(2, Number(window.devicePixelRatio) || 1);
      const w = canvas.clientWidth || window.innerWidth || 360;
      const h = canvas.clientHeight || window.innerHeight || 640;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.scale(dpr, dpr);

      const originX = w / 2;
      const originY = h * (typeof opts.originY === "number" ? Math.max(0, Math.min(1, opts.originY)) : 0.38);
      const particles = [];
      for (let i = 0; i < count; i++) {
        const angle = (-Math.PI / 2) + (Math.random() - 0.5) * Math.PI * 0.9;
        const speed = 5 + Math.random() * 7;
        particles.push({
          x: originX + (Math.random() - 0.5) * w * 0.25,
          y: originY + (Math.random() - 0.5) * 20,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 4 + Math.random() * 6,
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 0.3,
          color: colors[i % colors.length],
          round: Math.random() < 0.3
        });
      }

      const nowFn = () => (window.performance && window.performance.now) ? window.performance.now() : Date.now();
      const startedAt = nowFn();
      const tick = () => {
        const elapsed = nowFn() - startedAt;
        ctx.clearRect(0, 0, w, h);
        // 終盤 40% でフェードアウト
        const fadeStart = durationMs * 0.6;
        const alpha = elapsed <= fadeStart ? 1 : Math.max(0, 1 - (elapsed - fadeStart) / (durationMs * 0.4));
        particles.forEach((p) => {
          p.vy += 0.18;
          p.vx *= 0.995;
          p.vy *= 0.995;
          p.x += p.vx;
          p.y += p.vy;
          p.rot += p.vrot;
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          if (p.round) {
            ctx.beginPath();
            ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
          }
          ctx.restore();
        });
        if (elapsed < durationMs) {
          leapConfettiRaf = requestAnimationFrame(tick);
        } else {
          try { canvas.remove(); } catch (e) {}
          if (leapConfettiEl === canvas) leapConfettiEl = null;
        }
      };
      leapConfettiRaf = requestAnimationFrame(tick);
      return true;
    }

    if (typeof document !== "undefined") {
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", syncMotionToggleUi);
      else syncMotionToggleUi();
    }
