import React from 'react';
import { User } from 'firebase/auth';
import { AppView, SCHOOL_LOGO_URL } from '../types/exam';

interface HeaderProps {
  currentView: AppView;
  user: User | null;
  hasCompletedSession: boolean;
  onNavigate: (view: AppView) => void;
  onScrollToRules: () => void;
  onOpenTeacherPin: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentView,
  user,
  hasCompletedSession,
  onNavigate,
  onScrollToRules,
  onOpenTeacherPin,
  onSignIn,
  onSignOut,
}) => {
  return (
    <header className="no-print sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
      <div className="max-w-[1280px] mx-auto px-6 h-20 flex items-center justify-between gap-8">
        {/* Zone 1: Top-left school logo & single-line institutional wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('portal')}
          className="flex items-center gap-3.5 text-left whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5C58] rounded-md"
        >
          <img
            src={SCHOOL_LOGO_URL}
            alt="Logo SMK Integral Hidayatullah Marisa"
            referrerPolicy="no-referrer"
            className="w-14 h-14 object-contain shrink-0"
          />
          <span className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            SMK Integral Hidayatullah Marisa
          </span>
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
          <button
            type="button"
            onClick={() => onNavigate('portal')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
              currentView === 'portal'
                ? 'border-[#0F5C58] text-[#0F5C58]'
                : 'border-transparent hover:text-slate-900 hover:border-slate-300'
            }`}
          >
            Portal Ujian
          </button>
          <button
            type="button"
            onClick={() => {
              onNavigate('portal');
              setTimeout(onScrollToRules, 60);
            }}
            className="whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:text-slate-900 hover:border-slate-300 transition-colors cursor-pointer"
          >
            Tata Tertib
          </button>
          {hasCompletedSession && (
            <button
              type="button"
              onClick={() => onNavigate('result')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                currentView === 'result'
                  ? 'border-[#0F5C58] text-[#0F5C58]'
                  : 'border-transparent hover:text-slate-900 hover:border-slate-300'
              }`}
            >
              Hasil Ujian
            </button>
          )}
          <button
            type="button"
            onClick={onOpenTeacherPin}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
              currentView === 'teacher'
                ? 'border-[#0F5C58] text-[#0F5C58]'
                : 'border-transparent hover:text-slate-900 hover:border-slate-300'
            }`}
          >
            Dashboard Guru
          </button>
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center gap-3 shrink-0">
          {user ? (
            <button
              type="button"
              onClick={onSignOut}
              className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Keluar Akun
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="px-4 py-2 text-xs sm:text-sm font-medium text-white bg-[#0F5C58] hover:bg-[#0B4643] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Masuk Google
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
