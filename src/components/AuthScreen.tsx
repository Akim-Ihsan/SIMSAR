import { useState, type FormEvent } from 'react';
import {
  Building2,
  Check,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Package,
  ShieldCheck,
  User,
} from 'lucide-react';
import { api, setSessionToken } from '../lib/api';
import type { AuthStatusResponse, UserAccount } from '../types/simsar';

interface AuthScreenProps {
  authStatus: AuthStatusResponse;
  onAuthenticated: (user: UserAccount) => void;
}

export function AuthScreen({ authStatus, onAuthenticated }: AuthScreenProps) {
  const isBootstrap = authStatus.needsBootstrap;
  const [name, setName] = useState('Admin SIMSAR');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [logoError, setLogoError] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (isBootstrap && password !== confirmPassword) {
      setError('Konfirmasi kata sandi tidak cocok.');
      return;
    }
    if (isBootstrap && password.length < 8) {
      setError('Kata sandi administrator minimal 8 karakter.');
      return;
    }
    setSubmitting(true);
    try {
      const res = isBootstrap
        ? await api.bootstrapAdmin({ name: name.trim(), email: email.trim(), password })
        : await api.login({ email: email.trim(), password });
      setSessionToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses autentikasi.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="relative min-h-screen flex items-center justify-center p-5 sm:p-8 overflow-hidden"
      style={{
        background:
          'radial-gradient(circle at 15% 15%, rgba(139,92,246,0.28), transparent 32%), radial-gradient(circle at 85% 85%, rgba(99,102,241,0.22), transparent 30%), linear-gradient(135deg, #17102f 0%, #271451 46%, #4c1d95 100%)',
      }}
    >
      {/* Subtle geometric background rings matching SIMSAR original design */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed w-[520px] h-[520px] rounded-full border border-white/10 -left-[220px] -top-[220px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed w-[640px] h-[640px] rounded-full border border-white/[0.08] -right-[300px] -bottom-[300px]"
      />

      {/* Split Card Shell */}
      <div className="relative z-10 w-full max-w-[1040px] min-h-[620px] grid grid-cols-1 lg:grid-cols-[1.06fr_0.94fr] bg-white/[0.98] rounded-[28px] overflow-hidden shadow-[0_30px_80px_rgba(0,0,0,0.32),0_8px_25px_rgba(0,0,0,0.14)]">
        {/* Left Visual Panel */}
        <div
          className="relative overflow-hidden p-8 sm:p-11 lg:p-12 text-white flex flex-col justify-between"
          style={{
            background: 'linear-gradient(145deg, #24104f 0%, #461b8d 55%, #5b21b6 100%)',
          }}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute w-[460px] h-[460px] rounded-full border border-white/10 -right-[210px] -top-[175px]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute w-[340px] h-[340px] rounded-full border border-white/[0.08] -left-[175px] -bottom-[175px]"
          />

          {/* Top Brand Lockup */}
          <div className="relative z-10 flex items-center gap-3.5">
            <div className="w-14 h-14 rounded-2xl bg-white p-1.5 shadow-[0_8px_20px_rgba(0,0,0,0.2)] flex items-center justify-center shrink-0">
              {!logoError ? (
                <img
                  src="/images/logo-sekolah.png"
                  alt="Logo SMK Negeri 1 Geger"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoError(true)}
                  className="w-full h-full object-contain"
                />
              ) : (
                <ShieldCheck className="w-7 h-7 text-[#5b21b6]" />
              )}
            </div>
            <div>
              <div className="font-display text-2xl font-extrabold tracking-tight leading-none">
                SIMSAR
              </div>
              <div className="mt-1.5 text-xs text-violet-200/90">
                Sistem Inventaris Sarana &amp; Prasarana
              </div>
            </div>
          </div>

          {/* Center Hero Copy */}
          <div className="relative z-10 my-10 lg:my-auto py-2 lg:py-8">
            <div className="text-[11px] font-semibold tracking-[0.1em] uppercase text-violet-200/90">
              Sistem Informasi Sekolah
            </div>

            <h1 className="mt-4 max-w-[460px] font-display text-[clamp(2rem,3.6vw,2.9rem)] font-bold leading-[1.09] tracking-[-0.025em] text-balance">
              Kelola Inventaris Sekolah dengan Lebih Teratur.
            </h1>

            <p className="mt-4 max-w-[430px] text-[14.5px] leading-[1.7] text-violet-100/85">
              SIMSAR membantu SMK Negeri 1 Geger mengelola data sarana dan prasarana secara
              terpusat, terukur, dan mudah dipantau.
            </p>

            {/* 3 Glass Preview Cards */}
            <div className="mt-8 grid grid-cols-3 gap-3 max-w-[460px]">
              {[
                { icon: Package, title: 'Inventaris', sub: 'Data barang' },
                { icon: Building2, title: 'Ruangan', sub: 'Lokasi aset' },
                { icon: Check, title: 'Verifikasi', sub: 'Kontrol aset' },
              ].map(({ icon: Icon, title, sub }) => (
                <div
                  key={title}
                  className="p-3.5 rounded-2xl bg-white/[0.08] border border-white/[0.12] backdrop-blur-sm"
                >
                  <div className="w-8 h-8 rounded-xl bg-white/[0.14] flex items-center justify-center mb-3">
                    <Icon className="w-4 h-4 text-violet-100" />
                  </div>
                  <div className="text-[13px] font-semibold text-white leading-tight">{title}</div>
                  <div className="mt-0.5 text-[11px] text-violet-200/80">{sub}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Bottom School Location */}
          <div className="relative z-10 text-xs text-violet-200/75">
            SMK Negeri 1 Geger · Kabupaten Madiun
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="p-8 sm:p-11 lg:p-14 flex flex-col justify-center bg-white">
          <div className="w-full max-w-[380px] mx-auto">
            <h2 className="font-display text-[28px] font-bold text-[#182033] tracking-tight leading-tight">
              {isBootstrap ? 'Aktivasi Admin' : 'Selamat Datang'}
            </h2>
            <p className="mt-1.5 text-sm text-[#6b7280]">
              {isBootstrap
                ? 'Buat akun administrator pertama untuk memulai SIMSAR.'
                : 'Masuk ke SIMSAR untuk melanjutkan.'}
            </p>

            {error && (
              <div
                role="alert"
                className="mt-5 px-3.5 py-2.5 rounded-xl border border-red-200 bg-red-50 text-xs text-red-700 leading-relaxed"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-7 space-y-4">
              {isBootstrap && (
                <div>
                  <label
                    htmlFor="auth-name"
                    className="block text-xs font-semibold text-[#182033] mb-1.5"
                  >
                    Nama Lengkap
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="auth-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Contoh: Admin Sarpras"
                      className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-[#d6def5] bg-[#eef3ff] text-sm text-[#182033] placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#6d28d9] focus:ring-2 focus:ring-[#6d28d9]/20 transition-colors"
                    />
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-semibold text-[#182033] mb-1.5"
                >
                  Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@smkn1geger.sch.id"
                    className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-[#d6def5] bg-[#eef3ff] text-sm text-[#182033] placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#6d28d9] focus:ring-2 focus:ring-[#6d28d9]/20 transition-colors"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="auth-pw"
                  className="block text-xs font-semibold text-[#182033] mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-pw"
                    type={showPw ? 'text' : 'password'}
                    required
                    minLength={isBootstrap ? 8 : 1}
                    autoComplete={isBootstrap ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={isBootstrap ? 'Minimal 8 karakter' : 'Masukkan password'}
                    className="w-full h-11 pl-10 pr-10 rounded-xl border border-[#d6def5] bg-[#eef3ff] text-sm text-[#182033] placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#6d28d9] focus:ring-2 focus:ring-[#6d28d9]/20 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1.5 cursor-pointer"
                    aria-label={showPw ? 'Sembunyikan password' : 'Lihat password'}
                  >
                    {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {isBootstrap && (
                <div>
                  <label
                    htmlFor="auth-pw-confirm"
                    className="block text-xs font-semibold text-[#182033] mb-1.5"
                  >
                    Ulangi Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="auth-pw-confirm"
                      type={showPw ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Ketik ulang password"
                      className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-[#d6def5] bg-[#eef3ff] text-sm text-[#182033] placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#6d28d9] focus:ring-2 focus:ring-[#6d28d9]/20 transition-colors"
                    />
                  </div>
                </div>
              )}

              {!isBootstrap && (
                <label className="flex items-center gap-2 pt-0.5 text-xs text-[#4b5563] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-[#6d28d9] focus:ring-[#6d28d9]"
                  />
                  <span>Ingat saya di perangkat ini</span>
                </label>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 mt-2 rounded-xl bg-[#6d28d9] hover:bg-[#5b21b6] active:bg-[#4c1d95] disabled:opacity-60 text-white text-sm font-semibold shadow-[0_8px_20px_rgba(109,40,217,0.28)] transition-colors cursor-pointer"
              >
                {submitting
                  ? 'Memproses...'
                  : isBootstrap
                    ? 'Aktifkan Akun Administrator'
                    : 'Masuk ke SIMSAR'}
              </button>
            </form>

            <div className="mt-5 text-center text-[11.5px] text-[#6b7280]">
              {isBootstrap
                ? 'Formulir aktivasi otomatis terkunci setelah admin dibuat'
                : 'Akses terbatas untuk pengguna terdaftar'}
            </div>

            <div className="mt-8 pt-5 border-t border-slate-100 text-center text-[11px] text-slate-400">
              SIMSAR © 2026 · SMK Negeri 1 Geger
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
