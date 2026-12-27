/* =========================================================
   v2 剧情引擎（2026-12-24 全量重写：兼容 V1 正式剧本 ch0~ch6 全部节点语义）
   ---------------------------------------------------------
   支持节点：
     card / bg / music / sfx / show / hide / date / mark / cg
     say / narr / ask / choice（prompt + {text,goto,effects,flag} 对象或字符串选项）
     label / goto / if / branch / self / mat / goal / flag / stat / note / chatmsg
     wait / unlock / rest / hub / judge（结局判定）/ ending / end
   关键保证：
     · frame 栈支持调查子剧本跑完回到调查中枢，不丢主线位置
     · label 跳转基于 labelMap（标签名取 n.name || n.label）
     · scene 状态（背景/地点/台上立绘/音乐）实时维护并写入 snapshot，读档精确还原舞台
     · 暂停期间到达的延时步骤标记 _deferred，解除暂停必续跑，绝不卡死
   ========================================================= */

export class VNEngine {
  constructor(hooks = {}) {
    this.hooks = hooks;
    this.chapter = null;
    this.nodes = [];
    this.labels = new Map();
    this.frames = [];
    this.history = [];
    this.state = { auto: false, skip: false, typing: false, waiting: false, blocked: false, paused: false };
    this.typeTimer = null;
    this.autoTimer = null;
    this.skipTimer = null;
    this.fullText = '';
    this.choiceIndex = 0;
    this._destroyed = false;
    this._histIdx = -1;
    this._deferred = false;
    this.safeIndex = 0;
    this._typePos = 0;
    this._runSeq = 0;
    this.scene = { bgId: '', bgSrc: '', place: '', sprites: [], music: '' };
    this._seenDate = '';
  }

  _makeLabels(nodes) {
    const m = new Map();
    (nodes || []).forEach((n, i) => {
      if (n && n.t === 'label') {
        const key = n.name || n.label;
        if (key && !m.has(key)) m.set(key, i);
      }
    });
    return m;
  }
  loadData(chapter, at = 0) {
    this.chapter = chapter;
    this.nodes = chapter.nodes || [];
    this.labels = this._makeLabels(this.nodes);
    this.frames = [{ nodes: this.nodes, index: at, labels: this.labels, tag: 'main' }];
    this.index = at;
    this.safeIndex = at;
    this.history = [];
    this._histIdx = -1;
    this._deferred = false;
    this.scene = { bgId: '', bgSrc: '', place: '', sprites: [], music: '' };
    this._emitState();
    return chapter;
  }
  start(at = 0) { this._pushMainIndex(at); this.step(); }

  _cur() { return this.frames[this.frames.length - 1]; }
  _pushMainIndex(at) {
    if (!this.frames.length || this.frames[0].tag !== 'main') {
      this.frames = [{ nodes: this.nodes, index: at, labels: this.labels, tag: 'main' }];
    } else {
      this.frames = [this.frames[0]];
      this.frames[0].index = at;
    }
    this.index = at;
  }
  _syncIndex() { const f = this._cur(); this.index = f ? f.index : this.nodes.length; }
  _gotoLabel(name) {
    const f = this._cur();
    if (!f || !name) return false;
    const target = f.labels?.get(name) ?? this.labels.get(name);
    if (target === undefined) { try { console.warn('[vn] 未找到标签', name); } catch (e) {} return false; }
    f.index = target;
    this._syncIndex();
    return true;
  }

  step() {
    this._runSeq++;
    if (this._destroyed || this.state.blocked || this.state.paused) { this._deferred = true; return; }
    this._stopTimers();
    this._deferred = false;
    const f = this._cur();
    if (!f) return this._finishChapter();
    if (f.index >= f.nodes.length) {
      if (this.frames.length > 1) {
        const doneFrame = this.frames.pop();
        this._syncIndex();
        const seq0 = this._runSeq;
        if (typeof doneFrame.onDone === 'function') { try { doneFrame.onDone(); } catch (err) {} }
        if (this._runSeq !== seq0) return;   // onDone 内部已推进过引擎，绝不重复 step
        if (this.state.blocked || this.state.paused || this._destroyed) { this._deferred = true; return; }
        return this.step();
      }
      return this._finishChapter();
    }
    const node = f.nodes[f.index];
    if (!node) { f.index++; this._syncIndex(); return this.step(); }
    this.current = node;
    this.index = f.index;

    switch (node.t) {
      case 'label': f.index++; this._syncIndex(); return this.step();
      case 'goto': {
        const name = node.label || node.to || node.name;
        if (!this._gotoLabel(name)) f.index++;
        this._syncIndex();
        return this.step();
      }
      case 'if': {
        let ok = false;
        try { ok = !!(node.cond && node.cond(this.storyState || {}, this)); } catch (e) { ok = false; }
        const name = ok ? node.then : node.else;
        if (name) { if (!this._gotoLabel(name)) f.index++; } else f.index++;
        this._syncIndex();
        return this.step();
      }
      case 'branch': {
        let target = null;
        try { target = typeof node.decide === 'function' ? node.decide(this.storyState || {}, this) : (node.to || null); } catch (e) {}
        if (target) { if (!this._gotoLabel((node.prefix || '') + target)) f.index++; } else f.index++;
        this._syncIndex();
        return this.step();
      }

      case 'date':
      case 'mark': {
        this.scene.sprites = [];
        this.hooks.onNode?.(node);
        f.index++; this._syncIndex();
        if (node.t === 'date') { this._seenDate = node.text || ''; this.hooks.onDate?.(node.text); }
        this.skipTimer = setTimeout(() => this._guardedStep(), this.state.skip ? 80 : 650);
        return;
      }
      case 'card': {
        this.state.skip = false; this.state.auto = false;
        this.state.blocked = true;
        this._emitState();
        this.hooks.onCard?.(node, () => {
          if (this._destroyed) return;
          this.state.blocked = false;
          f.index++; this._syncIndex();
          this.step();
        });
        return;
      }
      case 'bg': {
        this.scene.bgId = node.id || '';
        this.scene.bgSrc = node.src || '';
        this.scene.place = node.place || node.label || this.scene.place || '';
        this.scene.sprites = [];
        this.hooks.onNode?.(node);
        f.index++; this._syncIndex();
        return this.step();
      }
      case 'music': {
        this.scene.music = node.id || '';
        this.hooks.onMusic?.(node.id, node);
        f.index++; this._syncIndex();
        return this.step();
      }
      case 'sfx': this.hooks.onSfx?.(node.id); f.index++; this._syncIndex(); return this.step();
      case 'cg': this.hooks.onNode?.(node); f.index++; this._syncIndex(); return this.step();
      case 'show': {
        const id = node.id;
        if (id && !this.scene.sprites.some(s => s.id === id)) this.scene.sprites.push({ id, pos: node.pos || 'center' });
        else if (id) this.scene.sprites = this.scene.sprites.map(s => s.id === id ? { id, pos: node.pos || s.pos } : s);
        this.hooks.onNode?.(node);
        f.index++; this._syncIndex(); return this.step();
      }
      case 'hide': {
        if (node.all) this.scene.sprites = [];
        else if (node.id) this.scene.sprites = this.scene.sprites.filter(s => s.id !== node.id);
        this.hooks.onNode?.(node);
        f.index++; this._syncIndex(); return this.step();
      }

      case 'say':
      case 'narr': {
        this.safeIndex = f.index;
        this._showText(node);
        return;
      }
      case 'choice': {
        this.safeIndex = f.index;
        this.state.blocked = true;
        this.state.auto = false;
        this.state.skip = false;
        this.choiceIndex = 0;
        this._emitState();
        this.hooks.onChoice?.(node, 0);
        return;
      }
      case 'ask': {
        this.state.blocked = true;
        this._emitState();
        this.hooks.onAsk?.(node.what, () => {
          if (this._destroyed) return;
          this.state.blocked = false;
          f.index++; this._syncIndex();
          this.step();
        });
        return;
      }

      case 'self':
        f.index++; this._syncIndex();
        this.hooks.onSelf?.(node);
        return this.step();
      case 'mat': {
        this.state.skip = false; this.state.auto = false;
        this.state.blocked = true;
        this._emitState();
        this.hooks.onMat?.(node, () => {
          if (this._destroyed) return;
          this.state.blocked = false;
          f.index++; this._syncIndex();
          this.step();
        });
        return;
      }
      case 'goal': f.index++; this._syncIndex(); this.hooks.onGoal?.(node); return this.step();
      case 'flag':
        if (this.storyState) this.storyState.flags[node.key] = node.value === undefined ? true : node.value;
        f.index++; this._syncIndex(); return this.step();
      case 'stat':
        if (this.storyState?.stats?.[node.who]) {
          const st = this.storyState.stats[node.who];
          if (typeof node.trust === 'number') st.trust = Math.max(0, Math.min(100, st.trust + node.trust));
          if (typeof node.pressure === 'number') st.pressure = Math.max(0, Math.min(100, st.pressure + node.pressure));
          if (node.stance) st.stance = node.stance;
        }
        f.index++; this._syncIndex(); return this.step();
      case 'note':
        if (this.storyState && node.text) {
          this.storyState.notes = this.storyState.notes || [];
          if (!this.storyState.notes.includes(node.text)) this.storyState.notes.push(node.text);
        }
        f.index++; this._syncIndex(); return this.step();
      case 'chatmsg': this.hooks.onChatMsg?.(node); f.index++; this._syncIndex(); return this.step();
      case 'wait':
        f.index++; this._syncIndex();
        this.skipTimer = setTimeout(() => this._guardedStep(), node.ms || 400);
        return;
      case 'unlock':
        if (this.storyState && node.id) {
          this.storyState.chaptersDone = this.storyState.chaptersDone || [];
          if (!this.storyState.chaptersDone.includes(node.id)) this.storyState.chaptersDone.push(node.id);
        }
        f.index++; this._syncIndex(); return this.step();

      case 'rest': {
        this.state.skip = false; this.state.auto = false;
        this.state.blocked = true;
        this._emitState();
        this.hooks.onRest?.(node, () => {
          if (this._destroyed) return;
          this.state.blocked = false;
          f.index++; this._syncIndex();
          this.step();
        });
        return;
      }
      case 'hub': {
        this.state.skip = false; this.state.auto = false;
        this.state.blocked = true;
        this._emitState();
        f.index++; this._syncIndex();
        this.hooks.onHub?.(node, () => {
          if (this._destroyed) return;
          this.state.blocked = false;
          this.step();
        });
        return;
      }
      case 'judge': {
        let id = null;
        try { id = this.hooks.onJudge?.(this.storyState || {}); } catch (e) {}
        if (id && this._gotoLabel('e_' + id)) return this.step();
        f.index++; this._syncIndex(); return this.step();
      }
      case 'ending':
        if (this.storyState) {
          this.storyState.ending = node.id || null;
          this.storyState.flags['ending_' + node.id] = true;
        }
        f.index++; this._syncIndex(); return this.step();
      case 'end':
        f.index++; this._syncIndex();
        this._finishChapter();
        return;
      default:
        f.index++; this._syncIndex(); return this.step();
    }
  }

  _guardedStep() {
    if (this._destroyed) return;
    if (this.state.paused) { this._deferred = true; return; }
    this.step();
  }

  _showText(node) {
    const rawWho = node.who || '';
    const displayWho = node.t === 'say' ? (node.name || rawWho) : '';
    const text = node.text || '';
    this.fullText = text;
    if (this._histIdx !== this.index) {
      this.history.push({ who: displayWho, whoId: rawWho, text });
      this._histIdx = this.index;
    }
    if (node.t === 'say' && rawWho && rawWho !== 'lin' && rawWho !== 'unk') {
      if (!this.scene.sprites.some(s => s.id === rawWho)) this.scene.sprites.push({ id: rawWho, pos: node.pos || 'center' });
    }

    this._typePos = 0;
    if (this.state.skip) {
      this.hooks.onNode?.({ ...node, who: displayWho, whoId: rawWho, text, full: true, skipping: true });
      this._cur().index++;
      this._syncIndex();
      this.skipTimer = setTimeout(() => this._guardedStep(), 45);
      return;
    }
    this.hooks.onNode?.({ ...node, who: displayWho, whoId: rawWho, text: '', full: false, skipping: false });
    this.state.typing = true;
    this._emitState();
    if (this.speedMs() <= 0) { this.finishTyping(); return; }
    this._scheduleTypeTick(node);
  }

  _scheduleTypeTick(node) {
    clearTimeout(this.typeTimer);
    const tick = () => {
      if (this._destroyed || this.state.paused || !this.state.typing || this.current !== node) return;
      this._typePos = Math.min(this.fullText.length, this._typePos + 1);
      const rawWho = node.who || '';
      const who = node.t === 'say' ? (node.name || rawWho) : '';
      this.hooks.onNode?.({ ...node, who, whoId: rawWho, text: this.fullText.slice(0, this._typePos), typing: true, full: this._typePos >= this.fullText.length });
      if (this._typePos < this.fullText.length) {
        this.typeTimer = setTimeout(tick, this.speedMs());
      } else {
        this.state.typing = false;
        this._emitState();
        if (this.state.auto && !this.state.paused && !this.state.blocked) this.autoTimer = setTimeout(() => this.advance(), this.autoDelay());
      }
    };
    this.typeTimer = setTimeout(tick, this.speedMs());
  }

  choose(i) {
    const f = this._cur();
    const node = this.current;
    if (!f || !node || node.t !== 'choice') return;
    const opts = node.options || [];
    if (i < 0 || i >= opts.length) return;
    const opt = typeof opts[i] === 'string' ? { text: opts[i] } : opts[i];
    const optText = opt.text || opt.label || '';
    this.hooks.onChoiceDone?.(i, optText);
    this.history.push({ who: '我', whoId: 'lin', text: optText });
    this._histIdx = -1;
    if (this.storyState) {
      this.storyState.choices = this.storyState.choices || [];
      this.storyState.choices.push({ chapter: this.chapter?.id, q: node.prompt || node.text || '', a: optText, ts: Date.now() });
    }
    this.state.blocked = false;
    try { this.hooks.onOption?.(opt, node); } catch (e) {}
    if (opt.flag && this.storyState) this.storyState.flags[opt.flag] = true;
    f.index++;
    if (opt.goto) this._gotoLabel(opt.goto);
    this._syncIndex();
    this._emitState();
    this.step();
  }
  moveChoice(delta) {
    const node = this.current;
    if (!node || node.t !== 'choice') return;
    const len = (node.options || []).length;
    if (!len) return;
    this.choiceIndex = (this.choiceIndex + delta + len) % len;
    this.hooks.onChoice?.(node, this.choiceIndex);
  }

  tap() {
    if (this.state.paused || this.state.blocked) return;
    if (this.state.typing) { this.finishTyping(); return; }
    this.advance();
  }
  finishTyping() {
    clearTimeout(this.typeTimer);
    this._typePos = this.fullText.length;
    clearTimeout(this.autoTimer);
    this.state.typing = false;
    const rawWho = this.current?.t === 'say' ? (this.current.who || '') : '';
    const who = this.current?.t === 'say' ? (this.current?.name || rawWho) : '';
    this.hooks.onNode?.({ ...this.current, who, whoId: rawWho, text: this.fullText, typing: false, full: true });
    this._emitState();
    if (this.state.auto && !this.state.paused && !this.state.blocked) this.autoTimer = setTimeout(() => this.advance(), this.autoDelay());
  }
  advance() {
    clearTimeout(this.autoTimer);
    if (this.state.blocked || this.state.paused) return;
    const f = this._cur();
    if (!f) return;
    f.index++;
    this._syncIndex();
    this.step();
  }

  toggleAuto() { this.setAuto(!this.state.auto); }
  setAuto(v) {
    this.state.auto = !!v;
    if (this.state.auto) this.state.skip = false;
    this._emitState();
    clearTimeout(this.autoTimer);
    if (this.state.auto && !this.state.typing && !this.state.blocked && !this.state.paused) {
      this.autoTimer = setTimeout(() => this.advance(), this.autoDelay());
    }
  }
  toggleSkip() { this.setSkip(!this.state.skip); }
  setSkip(v) {
    this.state.skip = !!v;
    this._emitState();
    clearTimeout(this.skipTimer);
    clearTimeout(this.typeTimer);
    if (this.state.skip) {
      this.state.auto = false;
      if (this.state.typing) {
        this.state.typing = false;
        const cur = this.current;
        const rawWho = cur?.t === 'say' ? (cur.who || '') : '';
        const who = cur?.t === 'say' ? (cur.name || rawWho) : '';
        this.hooks.onNode?.({ ...cur, who, whoId: rawWho, text: this.fullText, typing: false, full: true, skipping: true });
        this._cur().index++;
        this._syncIndex();
      }
      this.step();
    } else if (this._deferred) {
      this._deferred = false;
      this.step();
    }
  }
  setPaused(v) {
    const next = !!v;
    if (this.state.paused === next) return;   // 幂等：未处于暂停时不打断正在打的字或重复起计时器
    this.state.paused = next;
    if (next) {
      if (this.skipTimer) this._deferred = true;
      clearTimeout(this.typeTimer);
      clearTimeout(this.autoTimer);
      clearTimeout(this.skipTimer);
    } else {
      if (this.state.blocked) { this._emitState(); return; }
      if (this.state.typing && this.current && (this.current.t === 'say' || this.current.t === 'narr')) {
        this._deferred = false;
        this._scheduleTypeTick(this.current);
      } else if (this._deferred || this.state.skip) {
        this._deferred = false;
        clearTimeout(this.skipTimer);
        setTimeout(() => this._guardedStep(), 30);
      } else if (this.state.auto && !this.state.blocked) {
        clearTimeout(this.autoTimer);
        this.autoTimer = setTimeout(() => this.advance(), this.autoDelay());
      }
    }
    this._emitState();
  }

  _speedNum() {
    const s = (typeof window !== 'undefined' && window.__v2Settings?.textSpeed) ?? 'normal';
    return (typeof s === 'number') ? s : ({ slow: 25, normal: 50, fast: 80, instant: 100 }[s] ?? 50);
  }
  speedMs() {
    const n = this._speedNum();
    if (n <= 10) return 62;
    if (n <= 55) return 30;
    if (n <= 85) return 14;
    return 0;
  }
  autoDelay() {
    const n = this._speedNum();
    const k = Math.max(0.4, Math.min(3, Number(window.__v2Settings?.autoSpeed) || 1));
    return Math.round(Math.max(240, 700 - n * 5) * k);
  }

  snapshot() {
    return {
      id: this.chapter?.id,
      index: this.index,
      safeIndex: this.safeIndex,
      history: this.history.slice(-240),
      scene: JSON.parse(JSON.stringify(this.scene || { bgId: '', sprites: [] }))
    };
  }
  restore(snap) {
    if (!snap || snap.id !== this.chapter?.id) return false;
    const idx = Math.max(0, Number.isInteger(snap.safeIndex) ? snap.safeIndex : (snap.index || 0));
    this.frames = [{ nodes: this.nodes, index: idx, labels: this.labels, tag: 'main' }];
    this.index = idx;
    this.safeIndex = idx;
    this.history = (snap.history || []).slice();
    this._histIdx = idx;   // 当前句已在 history 里，不重复入栈
    this.scene = snap.scene ? JSON.parse(JSON.stringify(snap.scene)) : { bgId: '', bgSrc: '', place: '', sprites: [], music: '' };
    this.state.paused = false; this.state.blocked = false; this.state.typing = false; this._deferred = false;
    this.state.skip = false; this.state.auto = false;
    const node = this.nodes[idx];
    if (node && (node.t === 'say' || node.t === 'narr')) {
      const rawWho = node.who || '';
      this.current = node;
      this.fullText = node.text || '';
      this._typePos = this.fullText.length;
      this.hooks.onNode?.({ ...node, who: node.t === 'say' ? (node.name || rawWho) : '', whoId: rawWho, text: this.fullText, typing: false, full: true });
      this._emitState();
    } else {
      this.step();
    }
    return true;
  }

  _stopTimers() { clearTimeout(this.typeTimer); clearTimeout(this.autoTimer); clearTimeout(this.skipTimer); }
  _emitState() { this.hooks.onState?.({ ...this.state, index: this.index, total: this.nodes.length }); }
  _finishChapter() {
    this.state.blocked = true; this.state.typing = false;
    this._stopTimers();
    this._emitState();
    this.hooks.onEnd?.(this.chapter);
  }
  destroy() { this._destroyed = true; this._stopTimers(); }
}
