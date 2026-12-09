"use client";

import { useI18n } from "@/lib/i18n";
import Link from "next/link";
import { NeonVaultLogo } from "./BrandLogo";
import { usePwa } from "./PwaInstallPrompt";

export function SiteFooter() {
  const { t } = useI18n();
  const { isStandalone, openInstallPrompt } = usePwa();

  return (
    <footer className="px-safe border-t border-slate-800/80 bg-[#0b1120] pt-8 pb-[calc(2rem+env(safe-area-inset-bottom,0px))]">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6">
        <Link href="/" className="transition hover:opacity-90">
          <NeonVaultLogo size="sm" />
        </Link>

        <div className="flex flex-col items-center gap-2 text-center text-xs text-slate-500 sm:flex-row sm:gap-4 sm:text-right">
          {!isStandalone && (
            <button
              type="button"
              onClick={openInstallPrompt}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/20"
            >
              <span>📲</span>
              <span>{t.common.installApp}</span>
            </button>
          )}
          <div>{t.common.footerText}</div>
        </div>
      </div>
    </footer>
  );
}
