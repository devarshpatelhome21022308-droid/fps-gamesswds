export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private volume = 0.7;
  private enabled = true;
  private ambientSource: AudioBufferSourceNode | null = null;
  private footstepTimer = 0;
  private footstepInterval = 0;

  init() {
    if (this.ctx) return;
    try {
      this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);
      this.startAmbient();
    } catch {
      this.enabled = false;
    }
  }

  resume() {
    if (this.ctx?.state === "suspended") this.ctx.resume();
  }

  setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain) this.masterGain.gain.setTargetAtTime(this.volume, this.ctx!.currentTime, 0.05);
  }

  getVolume() { return this.volume; }

  private get ac(): AudioContext { return this.ctx!; }

  private noise(duration: number, gain: GainNode) {
    const buf = this.ac.createBuffer(1, Math.floor(this.ac.sampleRate * duration), this.ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ac.createBufferSource();
    src.buffer = buf;
    src.connect(gain);
    return src;
  }

  playGunshot() {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    this.resume();
    const now = this.ac.currentTime;

    const osc = this.ac.createOscillator();
    const oscGain = this.ac.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(40, now + 0.08);
    oscGain.gain.setValueAtTime(0.8, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(oscGain);
    oscGain.connect(this.masterGain);
    osc.start(now); osc.stop(now + 0.12);

    const ng = this.ac.createGain();
    const hpf = this.ac.createBiquadFilter();
    hpf.type = "highpass";
    hpf.frequency.value = 2200;
    ng.gain.setValueAtTime(0.55, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    ng.connect(hpf);
    hpf.connect(this.masterGain);
    const ns = this.noise(0.07, ng);
    ns.start(now); ns.stop(now + 0.07);

    const sg = this.ac.createGain();
    const bpf = this.ac.createBiquadFilter();
    bpf.type = "bandpass";
    bpf.frequency.value = 900;
    bpf.Q.value = 0.5;
    sg.gain.setValueAtTime(0.35, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    const ns2 = this.noise(0.09, sg);
    sg.connect(bpf);
    bpf.connect(this.masterGain);
    ns2.start(now); ns2.stop(now + 0.09);
  }

  playReload() {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    this.resume();
    const now = this.ac.currentTime;

    const click1G = this.ac.createGain();
    click1G.gain.setValueAtTime(0.4, now);
    click1G.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    const bpf1 = this.ac.createBiquadFilter();
    bpf1.type = "bandpass"; bpf1.frequency.value = 1800; bpf1.Q.value = 3;
    const ns1 = this.noise(0.06, click1G);
    click1G.connect(bpf1); bpf1.connect(this.masterGain); ns1.start(now);

    const click2G = this.ac.createGain();
    click2G.gain.setValueAtTime(0.5, now + 1.2);
    click2G.gain.exponentialRampToValueAtTime(0.001, now + 1.28);
    const bpf2 = this.ac.createBiquadFilter();
    bpf2.type = "bandpass"; bpf2.frequency.value = 2400; bpf2.Q.value = 2;
    const ns3 = this.noise(0.08, click2G);
    click2G.connect(bpf2); bpf2.connect(this.masterGain); ns3.start(now + 1.2);

    const cGain = this.ac.createGain();
    cGain.gain.setValueAtTime(0.3, now + 1.6);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 1.72);
    const bpf3 = this.ac.createBiquadFilter();
    bpf3.type = "bandpass"; bpf3.frequency.value = 1200; bpf3.Q.value = 1.5;
    const ns4 = this.noise(0.12, cGain);
    cGain.connect(bpf3); bpf3.connect(this.masterGain); ns4.start(now + 1.6);
  }

  playHit() {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    this.resume();
    const now = this.ac.currentTime;
    const g = this.ac.createGain();
    const bpf = this.ac.createBiquadFilter();
    bpf.type = "bandpass"; bpf.frequency.value = 1600; bpf.Q.value = 1;
    g.gain.setValueAtTime(0.25, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    g.connect(bpf); bpf.connect(this.masterGain);
    const ns = this.noise(0.05, g);
    ns.start(now); ns.stop(now + 0.05);
  }

  playDamage() {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    this.resume();
    const now = this.ac.currentTime;
    const osc = this.ac.createOscillator();
    const g = this.ac.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(80, now + 0.15);
    g.gain.setValueAtTime(0.2, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(g); g.connect(this.masterGain);
    osc.start(now); osc.stop(now + 0.15);
  }

  playPickup(isAmmo = false) {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    this.resume();
    const now = this.ac.currentTime;
    const freq1 = isAmmo ? 880 : 660;
    const freq2 = isAmmo ? 1100 : 880;
    for (let i = 0; i < 2; i++) {
      const osc = this.ac.createOscillator();
      const g = this.ac.createGain();
      osc.type = "sine";
      osc.frequency.value = i === 0 ? freq1 : freq2;
      g.gain.setValueAtTime(0.18, now + i * 0.07);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.12);
      osc.connect(g); g.connect(this.masterGain);
      osc.start(now + i * 0.07); osc.stop(now + i * 0.07 + 0.12);
    }
  }

  playKillStreak(level: 1 | 2 | 3) {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    this.resume();
    const now = this.ac.currentTime;
    const master = this.masterGain;
    const notes = level === 1 ? [440, 550, 660] : level === 2 ? [440, 550, 660, 770, 880] : [440, 550, 660, 770, 880, 1100];
    notes.forEach((freq, i) => {
      const osc = this.ac.createOscillator();
      const g = this.ac.createGain();
      osc.type = "triangle";
      osc.frequency.value = freq;
      g.gain.setValueAtTime(0.14, now + i * 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.1);
      osc.connect(g); g.connect(master);
      osc.start(now + i * 0.06); osc.stop(now + i * 0.06 + 0.1);
    });
  }

  updateFootsteps(dt: number, isMoving: boolean, isSprinting: boolean) {
    if (!isMoving) { this.footstepTimer = 0; return; }
    this.footstepInterval = isSprinting ? 0.28 : 0.42;
    this.footstepTimer += dt;
    if (this.footstepTimer >= this.footstepInterval) {
      this.footstepTimer = 0;
      this.playFootstep();
    }
  }

  private playFootstep() {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    this.resume();
    const now = this.ac.currentTime;
    const g = this.ac.createGain();
    const lpf = this.ac.createBiquadFilter();
    lpf.type = "lowpass";
    lpf.frequency.value = 400 + Math.random() * 200;
    g.gain.setValueAtTime(0.08 + Math.random() * 0.04, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    g.connect(lpf); lpf.connect(this.masterGain);
    const ns = this.noise(0.06, g);
    ns.start(now); ns.stop(now + 0.06);
  }

  private startAmbient() {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const sampleRate = this.ac.sampleRate;
    const duration = 8;
    const buf = this.ac.createBuffer(1, sampleRate * duration, sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.012;
    }
    const src = this.ac.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const lpf = this.ac.createBiquadFilter();
    lpf.type = "lowpass"; lpf.frequency.value = 280;

    const ambGain = this.ac.createGain();
    ambGain.gain.value = 0.4;

    src.connect(lpf); lpf.connect(ambGain); ambGain.connect(this.masterGain);
    src.start();
    this.ambientSource = src;
  }

  dispose() {
    this.ambientSource?.stop();
    this.ctx?.close();
    this.ctx = null;
  }
}
