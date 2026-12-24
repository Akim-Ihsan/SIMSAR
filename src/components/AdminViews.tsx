import { useState, type FormEvent } from 'react';
import { Copy, Database, Download, Plus, ShieldAlert, X } from 'lucide-react';
import { api } from '../lib/api';
import { formatDateId, type BootstrapSnapshot, type UserAccount, type UserRole } from '../types/simsar';

interface UsersViewProps {
  snapshot: BootstrapSnapshot;
  currentUser: UserAccount;
  onSnapshotUpdate: (snapshot: BootstrapSnapshot) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function UsersView({ snapshot, currentUser, onSnapshotUpdate, onNotify }: UsersViewProps) {
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('operator');
  const [busy, setBusy] = useState(false);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.createUser({
        name: name.trim(),
        email: email.trim(),
        password,
        role,
      });
      onSnapshotUpdate(res.snapshot);
      onNotify(`Akun ${email} berhasil dibuat.`, 'success');
      setShowAdd(false);
      setName('');
      setEmail('');
      setPassword('');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat akun.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(u: UserAccount) {
    setBusy(true);
    try {
      const res = await api.updateUser(u.id, { active: !u.active });
      onSnapshotUpdate(res.snapshot);
      onNotify(`Status ${u.name} diperbarui.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengubah status.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="simsar-hero rounded-2xl p-5 lg:p-6 text-white flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-medium text-violet-200/90">Manajemen Akses</div>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight">
            Pengguna &amp; Hak Akses
          </h1>
          <p className="mt-1 text-sm text-violet-100/85">
            Admin (akses penuh) · Operator (inventaris, verifikasi, BAST) · Pimpinan (lihat &amp; laporan).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="h-9 px-4 rounded-xl bg-white hover:bg-violet-50 text-[#2b1463] text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          Tambah Pengguna
        </button>
      </div>

      <div className="simsar-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="simsar-thead text-left text-xs font-semibold">
                <th className="py-3 px-4">Nama</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Dibuat</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70">
              {snapshot.users.map((u) => (
                <tr key={u.id} className="even:bg-[#f6f8fd]">
                  <td className="py-2.5 px-4 font-medium text-slate-900">{u.name}</td>
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{u.email}</td>
                  <td className="py-2.5 px-4 text-xs uppercase font-semibold text-slate-700">
                    {u.role}
                  </td>
                  <td className="py-2.5 px-4 text-xs">
                    <span className={u.active ? 'text-emerald-700 font-medium' : 'text-red-700 font-medium'}>
                      {u.active ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-500 tabular-nums">
                    {formatDateId(u.created_at)}
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    {u.id !== currentUser.id && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void toggleActive(u)}
                        className="px-2.5 py-1 rounded border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        {u.active ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showAdd && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4"
          onClick={() => setShowAdd(false)}
        >
          <div
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 simsar-hero text-white flex items-center justify-between">
              <h2 className="font-display font-bold">Tambah Pengguna Baru</h2>
              <button type="button" onClick={() => setShowAdd(false)} className="text-violet-100 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nama</label>
                <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Kata Sandi (min. 8 karakter)</label>
                <input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
                <select value={role} onChange={(e) => setRole(e.target.value as UserRole)} className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm">
                  <option value="operator">Operator (Kelola inventaris & BAST)</option>
                  <option value="pimpinan">Pimpinan (Lihat & Laporan)</option>
                  <option value="admin">Admin (Akses penuh)</option>
                </select>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 cursor-pointer">
                  Batal
                </button>
                <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-[#4F39B8] text-white text-xs font-semibold cursor-pointer">
                  Simpan Akun
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

interface DeploymentViewProps {
  snapshot: BootstrapSnapshot;
  onSnapshotUpdate: (snapshot: BootstrapSnapshot) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

const AUDIT_COMMANDS = `hostnamectl
lscpu | grep -E 'Model name|CPU\\(s\\)|Thread|Core|Socket'
free -h
df -hT
cat /etc/os-release
nginx -v 2>&1
php -v | head -n 2
mariadb --version
composer --version
node -v
npm -v
systemctl is-active nginx
systemctl is-active php8.3-fpm
systemctl is-active mariadb
ip -br addr`;

const DEPLOY_CONFIG = `# /etc/systemd/system/simsar.service
[Unit]
Description=SIMSAR SMK Negeri 1 Geger
After=network.target

[Service]
Type=simple
WorkingDirectory=/var/www/simsar-app
ExecStart=/usr/bin/node /var/www/simsar-app/server.js
Restart=always
Environment=NODE_ENV=production
Environment=PORT=3000
EnvironmentFile=/var/www/simsar-app/.env
User=www-data
Group=www-data

[Install]
WantedBy=multi-user.target

# /etc/nginx/sites-available/simsar (reverse proxy port 3000)
server {
  listen 443 ssl;
  server_name simsar.smkn1geger.sch.id;
  client_max_body_size 10M;

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  }
}`;

const CHECKLIST_ITEMS = [
  ['Backup database dan uji pemulihan', 'Pastikan data dapat dipulihkan.'],
  ['Backup storage/app/public', 'Lindungi foto dan berkas dokumentasi.'],
  ['Verifikasi IP, DNS, NAT, HTTPS', 'Pastikan akses internal/eksternal (192.168.24.56).'],
  ['Audit UFW dan firewall Proxmox', 'Pastikan port 80/443/22 sesuai kebutuhan.'],
  ['Audit akun dan role', 'Pastikan hak akses Admin/Operator/Pimpinan benar.'],
  ['Audit migration & SHOW CREATE TABLE', 'Dapatkan DDL dan constraint aktual.'],
  ['Uji reset pada nonproduksi', 'Hindari penghapusan data operasional.'],
  ['Validasi tabel inventaris_unit / barcode', 'Jaga konsistensi transaksi/verifikasi.'],
  ['Uji cetak dan pemindaian Code 128', 'Pastikan barcode terbaca dan unik.'],
];

export function DeploymentView({ snapshot, onSnapshotUpdate, onNotify }: DeploymentViewProps) {
  const [checked, setChecked] = useState<number[]>([]);
  const [confirmPhrase, setConfirmPhrase] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleDownloadSql() {
    try {
      await api.downloadSchemaSql();
      onNotify('File skema MariaDB (.sql) berhasil diunduh.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengunduh SQL.', 'error');
    }
  }

  async function handleDownloadBackup() {
    try {
      await api.downloadBackupJson();
      onNotify('Backup JSON berhasil diunduh.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengunduh backup.', 'error');
    }
  }

  async function handleLoadSample() {
    setBusy(true);
    try {
      const res = await api.loadSampleData();
      onSnapshotUpdate(res.snapshot);
      onNotify(`${res.createdCount} data contoh uji coba dimuat.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat contoh.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleReset(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.resetData(confirmPhrase);
      onSnapshotUpdate(res.snapshot);
      setConfirmPhrase('');
      onNotify(
        `Reset selesai: ${res.summary.deletedInventaris} inventaris, ${res.summary.deletedUnits} unit, ${res.summary.deletedBast} BAST dihapus. Master data, pengguna, dan nomor urut barcode tetap aman.`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal reset data.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function copyCommands() {
    try {
      await navigator.clipboard.writeText(AUDIT_COMMANDS);
      onNotify('Perintah audit server disalin.', 'success');
    } catch {
      onNotify('Gagal menyalin otomatis. Blok teks untuk menyalin manual.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div className="simsar-hero rounded-2xl p-5 lg:p-6 text-white">
        <div className="text-xs font-medium text-violet-200/90">Infrastruktur &amp; Pemeliharaan</div>
        <h1 className="mt-1 font-display text-2xl font-bold tracking-tight">
          Deployment &amp; Backup Server
        </h1>
        <p className="mt-1 text-sm text-violet-100/85">
          Panduan siap pasang pada VM internal Proxmox VE (Ubuntu Server 24.04.4 LTS · Nginx 1.24 · Node 22 / MariaDB 10.11).
        </p>
      </div>

      {/* Spec + Downloads */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-7 simsar-card overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 bg-[#f3f5fc] border-b border-indigo-950/10">
            <h2 className="text-sm font-bold text-[#1e1145]">Ekspor Skema &amp; Cadangan</h2>
          </div>
          <div className="p-5 flex-1 flex flex-col justify-between gap-4">
            <p className="text-xs text-slate-700 leading-relaxed">
              Unduh skema <strong>MariaDB 10.11 (13 tabel)</strong> yang sudah dilengkapi tabel{' '}
              <span className="font-mono font-semibold text-[#5b21b6]">inventaris_unit</span> dan{' '}
              <span className="font-mono font-semibold text-[#5b21b6]">barcode_sequences</span> untuk format Code 128 yang tidak
              pernah menggunakan ulang nomor.
            </p>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => void handleDownloadSql()}
                className="h-9 px-4 rounded-xl bg-gradient-to-r from-[#5b21b6] to-[#7c3aed] hover:from-[#4c1d95] hover:to-[#6d28d9] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Database className="w-3.5 h-3.5" />
                Unduh Skema MariaDB (.sql)
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadBackup()}
                className="h-9 px-4 rounded-xl border border-slate-300 bg-[#f6f8fd] hover:bg-slate-200/70 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Unduh Backup Data (.json)
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleLoadSample()}
                className="h-9 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium cursor-pointer"
              >
                Muat 6 Data Uji Coba
              </button>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 simsar-hero text-white rounded-2xl p-5">
          <h2 className="text-sm font-bold text-white mb-3">Ringkasan Target VM</h2>
          <dl className="space-y-2 text-xs">
            {[
              ['Hostname', 'simsar'],
              ['Domain / URL', 'simsar.smkn1geger.sch.id'],
              ['IP LAN', '192.168.24.56 / 24'],
              ['Spesifikasi', '4 vCPU · 4 GB RAM · 100 GB'],
              ['Data aktif saat ini', `${snapshot.inventaris.length} jenis · ${snapshot.inventaris_unit.length} barcode unit`],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-2 border-b border-white/15 pb-1.5">
                <dt className="text-violet-200/85">{k}</dt>
                <dd className="font-mono font-medium text-white text-right">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      {/* Checklist */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            Checklist Sebelum Operasional Penuh
          </h2>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {checked.length}/{CHECKLIST_ITEMS.length} selesai
          </span>
        </div>
        <div className="divide-y divide-slate-100">
          {CHECKLIST_ITEMS.map(([title, desc], idx) => {
            const isChecked = checked.includes(idx);
            return (
              <label key={title} className="py-2.5 flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={() =>
                    setChecked((prev) =>
                      prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx]
                    )
                  }
                  className="mt-0.5 rounded border-slate-300 text-[#4F39B8]"
                />
                <div className="text-xs">
                  <div className={`font-medium ${isChecked ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                    {idx + 1}. {title}
                  </div>
                  <div className="text-slate-500">{desc}</div>
                </div>
              </label>
            );
          })}
        </div>
      </div>

      {/* Audit commands */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Perintah Audit Server (Read-Only)</h2>
          <button
            type="button"
            onClick={() => void copyCommands()}
            className="px-3 py-1 rounded border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Copy className="w-3 h-3" />
            Salin
          </button>
        </div>
        <pre className="p-4 rounded-lg bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
          {AUDIT_COMMANDS}
        </pre>
      </div>

      {/* Ubuntu Deployment Config */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Konfigurasi Service &amp; Nginx (Ubuntu 24.04)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Jalankan <span className="font-mono">npm run build</span> lalu aktifkan service. Atur{' '}
              <span className="font-mono">SIMSAR_DATA_DIR</span>,{' '}
              <span className="font-mono">SESSION_SECRET</span>, dan variabel opsional lainnya di{' '}
              <span className="font-mono">.env</span>.
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(DEPLOY_CONFIG);
                onNotify('Konfigurasi deployment disalin.', 'success');
              } catch {
                onNotify('Gagal menyalin otomatis. Blok teks untuk menyalin manual.', 'error');
              }
            }}
            className="px-3 py-1 rounded border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Copy className="w-3 h-3" />
            Salin
          </button>
        </div>
        <pre className="p-4 rounded-lg bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
          {DEPLOY_CONFIG}
        </pre>
      </div>

      {/* Danger Zone: Reset Data Pengujian */}
      <div className="simsar-card border-rose-300 overflow-hidden">
        <div className="px-5 py-3 bg-rose-100/90 border-b border-rose-200 flex items-center gap-2 text-rose-900">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <h2 className="text-sm font-bold">Reset Data Pengujian</h2>
        </div>
        <div className="p-5 space-y-3">
          <p className="text-xs text-slate-700 leading-relaxed">
            Menghapus seluruh data <strong>inventaris, unit barcode, foto, verifikasi, BAST, dan riwayat</strong>.
            Data master (Ruangan, Kategori, Sumber Dana, Kepemilikan), akun pengguna, dan urutan nomor barcode
            <strong> tetap dipertahankan</strong> sesuai aturan nomor tidak boleh digunakan ulang.
          </p>
          <form onSubmit={handleReset} className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <input
              type="text"
              value={confirmPhrase}
              onChange={(e) => setConfirmPhrase(e.target.value)}
              placeholder='Ketik "HAPUS DATA UJI" untuk konfirmasi'
              className="flex-1 max-w-sm h-9 px-3 rounded-xl border border-rose-300 bg-rose-50/40 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-rose-200"
            />
            <button
              type="submit"
              disabled={busy || confirmPhrase !== 'HAPUS DATA UJI'}
              className="h-9 px-4 rounded-xl bg-rose-700 hover:bg-rose-800 disabled:opacity-40 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              Hapus Data Pengujian
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
