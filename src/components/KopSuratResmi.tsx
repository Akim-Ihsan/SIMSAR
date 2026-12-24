interface KopSuratResmiProps {
  className?: string;
  compact?: boolean;
}

/**
 * Official letterhead (Kop Surat) for SMK Negeri 1 Geger — Provinsi Jawa Timur.
 * Shared across all printable official documents (BAST, Laporan Inventaris,
 * Lembar Label Barcode, and Riwayat Inventaris).
 */
export function KopSuratResmi({ className = '', compact = false }: KopSuratResmiProps) {
  return (
    <header className={`w-full text-black bg-white ${className}`}>
      <div
        className={`flex items-center ${compact ? 'gap-3 pb-2' : 'gap-4 sm:gap-6 pb-3'}`}
      >
        <img
          src="/images/logo-jatim.png"
          alt="Lambang Pemerintah Provinsi Jawa Timur"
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
            Pemerintah Provinsi Jawa Timur
          </div>
          <div
            className={`${
              compact ? 'text-[13px]' : 'text-base sm:text-[20px]'
            } font-normal tracking-[0.04em] uppercase mt-0.5`}
          >
            Dinas Pendidikan
          </div>
          <div
            className={`${
              compact ? 'text-[16px]' : 'text-xl sm:text-[26px]'
            } font-black tracking-[0.02em] uppercase mt-0.5`}
          >
            SMK Negeri 1 Geger
          </div>
          <div
            className={`${
              compact ? 'text-[10px]' : 'text-xs sm:text-[13px]'
            } mt-1 text-slate-900`}
            style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
          >
            Desa Nglandung, Geger, Kab. Madiun, Jawa Timur 63171
          </div>
          <div
            className={`${
              compact ? 'text-[9.5px]' : 'text-[11px] sm:text-[12.5px]'
            } mt-0.5 text-slate-900`}
            style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
          >
            Telepon (0351) 366099, smkn1geger.kab.madiun@gmail.com, www.smkn1geger.sch.id
          </div>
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
