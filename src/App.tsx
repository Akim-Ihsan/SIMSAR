/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Barcode,
  Building2,
  CheckSquare,
  FileBarChart2,
  History,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Plus,
  Search,
  Server,
  ShieldCheck,
  Tag,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { DeploymentView, UsersView } from './components/AdminViews';
import { AuthScreen } from './components/AuthScreen';
import { BarcodeCenterView } from './components/BarcodeCenterView';
import { BastView } from './components/BastView';
import { CommandPalette, type NavPage } from './components/CommandPalette';
import { DashboardView } from './components/DashboardView';
import { InventarisDetailDrawer } from './components/InventarisDetailDrawer';
import { InventarisFormModal } from './components/InventarisFormModal';
import { InventarisListView } from './components/InventarisListView';
import { LaporanView } from './components/LaporanView';
import { MasterDataView } from './components/MasterDataView';
import { RiwayatView } from './components/RiwayatView';
import { VerifikasiView } from './components/VerifikasiView';
import { api, setSessionToken } from './lib/api';
import type {
  AuthStatusResponse,
  BootstrapSnapshot,
  Inventaris,
  UserAccount,
} from './types/simsar';

const PAGE_LABELS: Record<NavPage, { group: string; label: string }> = {
  dashboard: { group: 'Utama', label: 'Dashboard' },
  inventaris: { group: 'Inventaris', label: 'Data Inventaris' },
  verifikasi: { group: 'Inventaris', label: 'Verifikasi Fisik' },
  barcode: { group: 'Inventaris', label: 'Barcode & Label' },
  bast: { group: 'Inventaris', label: 'Berita Acara (BAST)' },
  riwayat: { group: 'Inventaris', label: 'Riwayat Mutasi' },
  ruangan: { group: 'Master Data', label: 'Ruangan' },
  kategori: { group: 'Master Data', label: 'Kategori' },
  'sumber-dana': { group: 'Master Data', label: 'Sumber Dana' },
  kepemilikan: { group: 'Master Data', label: 'Kepemilikan' },
  laporan: { group: 'Laporan', label: 'Laporan Inventaris' },
  users: { group: 'Administrasi', label: 'Pengguna & Akses' },
  deployment: { group: 'Administrasi', label: 'Deployment & Backup' },
};

interface ToastState {
  id: number;
  message: string;
  tone: 'success' | 'error';
}

export default function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [snapshot, setSnapshot] = useState<BootstrapSnapshot | null>(null);
  const [loadingInit, setLoadingInit] = useState(true);
  const [page, setPage] = useState<NavPage>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [logoError, setLogoError] = useState(false);

  // Contextual overlays (keep list scroll/filter state intact)
  const [selectedItemId, setSelectedItemId] = useState<number | null>(null);
  const [focusUnitId, setFocusUnitId] = useState<number | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Inventaris | null>(null);

  // Cross-module handoffs
  const [initialRoomFilter, setInitialRoomFilter] = useState<number | null>(null);
  const [bastPreselectIds, setBastPreselectIds] = useState<number[]>([]);
  const [barcodePreselectIds, setBarcodePreselectIds] = useState<number[]>([]);
  const [loadingSample, setLoadingSample] = useState(false);

  const [toast, setToast] = useState<ToastState | null>(null);

  const notify = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    const id = Date.now();
    setToast({ id, message, tone });
    setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 3600);
  }, []);

  // Load initial auth status
  useEffect(() => {
    let active = true;
    api
      .authStatus()
      .then((status) => {
        if (active) setAuthStatus(status);
      })
      .catch(() => {
        if (active) {
          setAuthStatus({ needsBootstrap: false, envPasscodeConfigured: false });
        }
      })
      .finally(() => {
        if (active) setLoadingInit(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Global Ctrl+K shortcut
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        if (!currentUser || !snapshot) return;
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentUser, snapshot]);

  async function handleAuthenticated(user: UserAccount) {
    setCurrentUser(user);
    try {
      const data = await api.bootstrap();
      setSnapshot(data);
      setPage('dashboard');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memuat data server.', 'error');
    }
  }

  function handleLogout() {
    setSessionToken(null);
    setCurrentUser(null);
    setSnapshot(null);
    setSelectedItemId(null);
    setFormOpen(false);
    setSearchOpen(false);
    api
      .authStatus()
      .then(setAuthStatus)
      .catch(() => {});
  }

  async function handleLoadSampleData() {
    setLoadingSample(true);
    try {
      const res = await api.loadSampleData();
      setSnapshot(res.snapshot);
      notify(`${res.createdCount} data contoh uji coba dimuat.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memuat data uji coba.', 'error');
    } finally {
      setLoadingSample(false);
    }
  }

  const selectedItem = useMemo(
    () => (snapshot && selectedItemId ? snapshot.inventaris.find((i) => i.id === selectedItemId) || null : null),
    [snapshot, selectedItemId]
  );

  if (loadingInit || !authStatus) {
    return (
      <div className="min-h-screen bg-[#F6F7FA] flex items-center justify-center">
        <div className="text-sm text-slate-500">Memuat SIMSAR...</div>
      </div>
    );
  }

  if (!currentUser || !snapshot) {
    return <AuthScreen authStatus={authStatus} onAuthenticated={handleAuthenticated} />;
  }

  const canManage = currentUser.role === 'admin' || currentUser.role === 'operator';
  const isAdmin = currentUser.role === 'admin';

  const navGroups: Array<{
    title: string;
    items: Array<{ id: NavPage; label: string; icon: typeof LayoutDashboard; count?: number }>;
  }> = [
    {
      title: 'Utama',
      items: [{ id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }],
    },
    {
      title: 'Inventaris',
      items: [
        { id: 'inventaris', label: 'Data Inventaris', icon: Package, count: snapshot.stats.totalJenis || undefined },
        {
          id: 'verifikasi',
          label: 'Verifikasi Fisik',
          icon: CheckSquare,
          count: snapshot.stats.belumVerifikasi || undefined,
        },
        { id: 'barcode', label: 'Barcode & Label', icon: Barcode },
        { id: 'bast', label: 'Berita Acara', icon: ArrowRightLeft },
        { id: 'riwayat', label: 'Riwayat Mutasi', icon: History },
      ],
    },
    {
      title: 'Master Data',
      items: [
        { id: 'ruangan', label: 'Ruangan', icon: Building2 },
        { id: 'kategori', label: 'Kategori', icon: Layers },
        { id: 'sumber-dana', label: 'Sumber Dana', icon: Wallet },
        { id: 'kepemilikan', label: 'Kepemilikan', icon: Tag },
      ],
    },
    {
      title: 'Laporan',
      items: [{ id: 'laporan', label: 'Laporan Inventaris', icon: FileBarChart2 }],
    },
    ...(isAdmin
      ? [
          {
            title: 'Administrasi',
            items: [
              { id: 'users' as NavPage, label: 'Pengguna & Akses', icon: Users },
              { id: 'deployment' as NavPage, label: 'Deployment & Backup', icon: Server },
            ],
          },
        ]
      : []),
  ];

  const activeMeta = PAGE_LABELS[page];

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      {/* Brand */}
      <div className="h-14 px-4 border-b border-slate-200 flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={() => {
            setPage('dashboard');
            setMobileMenuOpen(false);
          }}
          className="flex items-center gap-2.5 text-left cursor-pointer min-w-0"
        >
          <div className="w-8 h-8 rounded-lg bg-[#F3F1FC] p-1 flex items-center justify-center shrink-0">
            {!logoError ? (
              <img
                src="/images/logo-sekolah.png"
                alt="SMKN 1 Geger"
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="w-full h-full object-contain"
              />
            ) : (
              <ShieldCheck className="w-4 h-4 text-[#4F39B8]" />
            )}
          </div>
          <div className="min-w-0">
            <div className="font-display font-bold text-sm text-slate-900 leading-none">
              SIMSAR
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 truncate">SMK Negeri 1 Geger</div>
          </div>
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg cursor-pointer"
          aria-label="Tutup menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {navGroups.map((group) => (
          <div key={group.title}>
            <div className="px-2.5 mb-1.5 text-[11px] font-semibold text-slate-400">
              {group.title}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = page === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setPage(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full px-2.5 py-2 rounded-lg text-[13px] font-medium flex items-center justify-between transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#F3F1FC] text-[#3F2D96]'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.count !== undefined && (
                      <span
                        className={`text-[11px] font-mono tabular-nums shrink-0 ${
                          active ? 'text-[#3F2D96]' : item.id === 'verifikasi' ? 'text-amber-700 font-semibold' : 'text-slate-400'
                        }`}
                      >
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Account footer */}
      <div className="p-3 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-slate-900 truncate">{currentUser.name}</div>
          <div className="text-[11px] text-slate-500 capitalize">{currentUser.role}</div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-red-700 transition-colors cursor-pointer shrink-0"
          title="Keluar"
          aria-label="Keluar"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F6F7FA] flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-[248px] shrink-0 sticky top-0 h-screen no-print">
        {sidebarContent}
      </aside>

      {/* Mobile sidebar */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-slate-950/40 flex animate-backdrop no-print"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside className="w-[260px] max-w-[82vw] h-full" onClick={(e) => e.stopPropagation()}>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label="Buka menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 whitespace-nowrap">
              <span className="hidden sm:inline text-slate-400">{activeMeta.group}</span>
              <span className="hidden sm:inline text-slate-300">/</span>
              <span className="font-semibold text-slate-900 truncate">{activeMeta.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="h-9 px-3 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs text-slate-500 inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Cari barang / scan barcode</span>
              <kbd className="hidden md:inline font-mono text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-500">
                Ctrl K
              </kbd>
            </button>

            {canManage && (
              <button
                type="button"
                onClick={() => {
                  setEditingItem(null);
                  setFormOpen(true);
                }}
                className="h-9 px-3.5 rounded-lg bg-[#4F39B8] hover:bg-[#3F2D96] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Barang</span>
              </button>
            )}
          </div>
        </header>

        {/* Main viewport */}
        <main className="flex-1 p-4 lg:p-8 max-w-[1360px] w-full mx-auto">
          {page === 'dashboard' && (
            <DashboardView
              snapshot={snapshot}
              currentUser={currentUser}
              onNavigate={setPage}
              onOpenAdd={() => {
                setEditingItem(null);
                setFormOpen(true);
              }}
              onSelectItem={(id) => {
                setFocusUnitId(null);
                setSelectedItemId(id);
              }}
              onLoadSampleData={() => void handleLoadSampleData()}
              loadingSample={loadingSample}
            />
          )}

          {page === 'inventaris' && (
            <InventarisListView
              snapshot={snapshot}
              currentUser={currentUser}
              initialRoomFilter={initialRoomFilter}
              onClearInitialRoomFilter={() => setInitialRoomFilter(null)}
              onSelectItem={(id) => {
                setFocusUnitId(null);
                setSelectedItemId(id);
              }}
              onOpenAdd={() => {
                setEditingItem(null);
                setFormOpen(true);
              }}
              onSnapshotUpdate={setSnapshot}
              onNotify={notify}
              onCreateBastWithItems={(ids) => {
                setBastPreselectIds(ids);
                setPage('bast');
              }}
              onPrintBarcodeItems={(ids) => {
                setBarcodePreselectIds(ids);
                setPage('barcode');
              }}
            />
          )}

          {page === 'verifikasi' && (
            <VerifikasiView
              snapshot={snapshot}
              currentUser={currentUser}
              onSelectItem={(id, unitId) => {
                setFocusUnitId(unitId ?? null);
                setSelectedItemId(id);
              }}
              onSnapshotUpdate={setSnapshot}
              onNotify={notify}
            />
          )}

          {page === 'barcode' && (
            <BarcodeCenterView
              snapshot={snapshot}
              currentUser={currentUser}
              preselectedItemIds={barcodePreselectIds}
              onClearPreselected={() => setBarcodePreselectIds([])}
              onSelectItem={(id, unitId) => {
                setFocusUnitId(unitId ?? null);
                setSelectedItemId(id);
              }}
              onSnapshotUpdate={setSnapshot}
              onNotify={notify}
            />
          )}

          {page === 'bast' && (
            <BastView
              snapshot={snapshot}
              currentUser={currentUser}
              preselectedItemIds={bastPreselectIds}
              onClearPreselected={() => setBastPreselectIds([])}
              onSnapshotUpdate={setSnapshot}
              onNotify={notify}
            />
          )}

          {page === 'riwayat' && (
            <RiwayatView
              snapshot={snapshot}
              onSelectItem={(id) => {
                setFocusUnitId(null);
                setSelectedItemId(id);
              }}
            />
          )}

          {(page === 'ruangan' ||
            page === 'kategori' ||
            page === 'sumber-dana' ||
            page === 'kepemilikan') && (
            <MasterDataView
              type={page}
              snapshot={snapshot}
              currentUser={currentUser}
              onSnapshotUpdate={setSnapshot}
              onNotify={notify}
            />
          )}

          {page === 'laporan' && <LaporanView snapshot={snapshot} onNotify={notify} />}

          {page === 'users' && isAdmin && (
            <UsersView
              snapshot={snapshot}
              currentUser={currentUser}
              onSnapshotUpdate={setSnapshot}
              onNotify={notify}
            />
          )}

          {page === 'deployment' && isAdmin && (
            <DeploymentView
              snapshot={snapshot}
              onSnapshotUpdate={setSnapshot}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Global Search / Barcode Scanner Modal */}
      <CommandPalette
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        snapshot={snapshot}
        onNavigate={setPage}
        onFilterRoom={(roomId) => setInitialRoomFilter(roomId)}
        onSelectItem={(itemId, unitId) => {
          setFocusUnitId(unitId ?? null);
          setSelectedItemId(itemId);
        }}
      />

      {/* Slide-over Detail Drawer */}
      <InventarisDetailDrawer
        item={selectedItem}
        focusUnitId={focusUnitId}
        snapshot={snapshot}
        currentUser={currentUser}
        onClose={() => {
          setSelectedItemId(null);
          setFocusUnitId(null);
        }}
        onEdit={(item) => {
          setEditingItem(item);
          setFormOpen(true);
        }}
        onSnapshotUpdate={setSnapshot}
        onNotify={notify}
        onPrintBarcodeForItem={(itemId) => {
          setSelectedItemId(null);
          setBarcodePreselectIds([itemId]);
          setPage('barcode');
        }}
      />

      {/* Slide-over Add / Edit Form */}
      <InventarisFormModal
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingItem(null);
        }}
        snapshot={snapshot}
        editingItem={editingItem}
        onSaved={(nextSnap, savedId) => {
          setSnapshot(nextSnap);
          setSelectedItemId(savedId);
        }}
        onNotify={notify}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-[60] max-w-sm px-4 py-3 rounded-xl border shadow-lg text-sm font-medium no-print ${
            toast.tone === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-slate-900 border-slate-800 text-white'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
