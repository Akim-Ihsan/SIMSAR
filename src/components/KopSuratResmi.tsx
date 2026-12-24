import { DEFAULT_SCHOOL_PROFILE, type SchoolProfile } from '../types/simsar';

interface KopSuratResmiProps {
  className?: string;
  compact?: boolean;
  profile?: SchoolProfile;
}

/**
 * Official letterhead (Kop Surat) — driven by Pengaturan Profil Sekolah
 * with SMK Negeri 1 Geger defaults as fallback. Shared across all printable
 * official documents (BAST, Laporan Inventaris, DIR, Barcode, Riwayat).
 */
export function KopSuratResmi({ className = '', compact = false, profile }: KopSuratResmiProps) {
  const p = { ...DEFAULT_SCHOOL_PROFILE, ...(profile || {}) };
  return (
    <header className={`w-full text-black bg-white ${className}`}>
      <div
        className={`flex items-center ${compact ? 'gap-3 pb-2' : 'gap-4 sm:gap-6 pb-3'}`}
      >
        <img
          src="/images/logo-jatim.png"
          alt={`Lambang ${p.instansi_baris_1}`}
          className={`${
            compact ? 'w-14 h-16' : 'w-20 h-24 sm:w-[88px] sm:h-[108px]'
          } object-contain shrink-0 select-none`}
        />
        <div
          className="flex-1 text-center leading-tight"
          style={{ fontFamily: '"Times New Roman", Times, Georgia, serif' }}
        >
          <div
            className={`${
              compact ? 'text-[13px]' : 'text-base sm:text-[21px]'
            } font-normal tracking-[0.04em] uppercase`}
          >
            {p.instansi_baris_1}
          </div>
          {p.instansi_baris_2 && (
            <div
              className={`${
                compact ? 'text-[13px]' : 'text-base sm:text-[20px]'
              } font-normal tracking-[0.04em] uppercase mt-0.5`}
            >
              {p.instansi_baris_2}
            </div>
          )}
          <div
            className={`${
              compact ? 'text-[16px]' : 'text-xl sm:text-[26px]'
            } font-black tracking-[0.02em] uppercase mt-0.5`}
          >
            {p.nama_sekolah}
          </div>
          {p.alamat && (
            <div
              className={`${
                compact ? 'text-[10px]' : 'text-xs sm:text-[13px]'
              } mt-1 text-slate-900`}
              style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
            >
              {p.alamat}
            </div>
          )}
          {p.kontak && (
            <div
              className={`${
                compact ? 'text-[9.5px]' : 'text-[11px] sm:text-[12.5px]'
              } mt-0.5 text-slate-900`}
              style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
            >
              {p.kontak}
            </div>
          )}
        </div>
        {/* Balance spacer so text sits visually centered across the full page width */}
        <div className={`${compact ? 'w-14' : 'hidden sm:block w-[88px]'} shrink-0`} aria-hidden="true" />
      </div>

      {/* Classic Indonesian official double horizontal rule (garis tebal-tipis) */}
      <div className="w-full" aria-hidden="true">
        <div className="border-t-[3px] border-black" />
        <div className="border-t border-black mt-[2px]" />
      </div>
    </header>
  );
}
