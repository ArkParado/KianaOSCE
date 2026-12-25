import React, { useState } from 'react';
import { Award, CheckCircle2, Flame, ImageDown, Lock, Sparkles, Trophy } from 'lucide-react';
import { getClawdGifPublicPath } from '../shared/clawdGifCatalog';
import { resolvePublicAssetUrl } from '../online/onlineConfig';
import type { ClawdBadgeStatus, StudyProfile } from '../utils/achievements';
import { exportStudyProfileCardPng } from './AchievementCardExport';

function getRarityStyle(rarity: ClawdBadgeStatus['rarity'], unlocked: boolean): {
  card: string;
  chip: string;
  label: string;
} {
  if (!unlocked) {
    return {
      card: 'border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] opacity-80',
      chip: 'bg-[var(--md-sys-color-surface-container)] text-[var(--md-sys-color-on-surface-variant)]',
      label: 'Chưa mở',
    };
  }
  if (rarity === 'epic') {
    return {
      card: 'border-amber-400/75 bg-amber-50/75 shadow-sm',
      chip: 'bg-amber-400 text-slate-950',
      label: 'Sử thi',
    };
  }
  if (rarity === 'rare') {
    return {
      card: 'border-sky-400/70 bg-sky-50/70 shadow-sm',
      chip: 'bg-sky-500 text-white',
      label: 'Hiếm',
    };
  }
  return {
    card: 'border-emerald-400/70 bg-emerald-50/70 shadow-sm',
    chip: 'bg-emerald-600 text-white',
    label: 'Đã mở',
  };
}

/**
 * Thanh tóm tắt Chuỗi ngày ôn thi & Huy hiệu siêu gọn đặt trên Trang chủ (ExamSetupPage).
 */
export const StudyStreakBanner: React.FC<{
  profile: StudyProfile;
  onOpenHistory?: () => void;
}> = ({ profile, onOpenHistory }) => {
  return (
    <section
      data-testid="study-streak-banner"
      className="paper-sheet rounded-[24px] px-4 py-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <span
            className={`flex h-10 w-10 items-center justify-center rounded-2xl ${
              profile.currentStreak > 0
                ? 'bg-amber-100 text-amber-700'
                : 'bg-[var(--md-sys-color-surface-container)] text-[var(--md-sys-color-on-surface-variant)]'
            }`}
          >
            <Flame className="h-5 w-5" />
          </span>
          <div>
            <div className="flex items-center gap-1.5">
              <span
                data-testid="streak-days-count"
                className="text-sm sm:text-base font-black text-[var(--md-sys-color-on-surface)] tabular-nums"
              >
                Chuỗi {profile.currentStreak} ngày
              </span>
              {profile.studiedToday ? (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                  <CheckCircle2 className="h-3 w-3" />
                  Hôm nay đã ôn
                </span>
              ) : (
                <span className="rounded-full bg-[var(--md-sys-color-surface-container)] px-2 py-0.5 text-[10px] font-bold text-[var(--md-sys-color-on-surface-variant)]">
                  Ôn 1 lượt để giữ chuỗi
                </span>
              )}
            </div>
            <p className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
              {profile.totalStations} trạm đã qua • Kỷ lục {profile.longestStreak} ngày
            </p>
          </div>
        </div>

        {/* 7 chấm mini lịch hoạt động tuần qua */}
        <div className="hidden md:flex items-center gap-1.5 pl-2 border-l border-[var(--md-sys-color-outline-variant)]">
          {profile.last7Days.map((d) => (
            <div key={d.dateKey} className="flex flex-col items-center gap-0.5">
              <span
                title={`${d.dateKey}: ${d.sessionsCount} lượt`}
                className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-extrabold ${
                  d.sessionsCount > 0
                    ? 'bg-emerald-500 text-white'
                    : d.isToday
                      ? 'border-2 border-dashed border-[var(--md-sys-color-primary)] text-[var(--md-sys-color-primary)]'
                      : 'bg-[var(--md-sys-color-surface-container)] text-[var(--md-sys-color-on-surface-variant)]'
                }`}
              >
                {d.sessionsCount > 0 ? '✓' : d.dayLabel}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <span
          data-testid="badges-summary-pill"
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--md-sys-color-primary-container)] px-3 py-1.5 text-xs font-extrabold text-[var(--md-sys-color-on-primary-container)]"
        >
          <Award className="h-3.5 w-3.5" />
          {profile.unlockedCount}/{profile.totalBadges} huy hiệu
        </span>
        {onOpenHistory && (
          <button
            type="button"
            onClick={onOpenHistory}
            data-testid="open-badges-from-home-btn"
            className="rounded-full border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] px-3 py-1.5 text-xs font-bold text-[var(--md-sys-color-on-surface)] transition hover:bg-[var(--md-sys-color-surface-container)] cursor-pointer"
          >
            Xem bộ sưu tập
          </button>
        )}
      </div>
    </section>
  );
};

/**
 * Thông báo nhỏ chúc mừng khi vừa mở khóa huy hiệu mới ngay sau lượt thi.
 */
export const NewlyUnlockedBadgesBanner: React.FC<{ badges: ClawdBadgeStatus[] }> = ({
  badges,
}) => {
  if (badges.length === 0) return null;
  return (
    <div
      data-testid="newly-unlocked-badges-banner"
      className="rounded-2xl border-2 border-amber-400/80 bg-amber-50 p-4 space-y-2.5"
    >
      <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-900">
        <Sparkles className="h-4 w-4 text-amber-600" />
        Mở khóa {badges.length} huy hiệu Clawd mới!
      </div>
      <div className="flex flex-wrap gap-2.5">
        {badges.map((b) => {
          const gifPath = getClawdGifPublicPath(b.gifId);
          return (
            <div
              key={b.id}
              className="flex items-center gap-2.5 rounded-2xl border border-amber-300 bg-white px-3 py-2 shadow-2xs"
            >
              {gifPath && (
                <img
                  src={resolvePublicAssetUrl(gifPath)}
                  alt={b.title}
                  loading="lazy"
                  className="clawd-pixel h-10 w-10 shrink-0 object-contain"
                />
              )}
              <div>
                <div className="text-xs font-black text-slate-900">{b.title}</div>
                <div className="text-[11px] text-slate-600">{b.description}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/**
 * Bảng Chuỗi ôn thi & Bộ sưu tập 10 Huy hiệu Clawd đầy đủ trên tab Lịch sử.
 */
export const StudyBadgesPanel: React.FC<{ profile: StudyProfile }> = ({ profile }) => {
  const [exporting, setExporting] = useState(false);

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      await exportStudyProfileCardPng(profile);
    } finally {
      setExporting(false);
    }
  };

  return (
    <section
      data-testid="study-badges-panel"
      className="rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[var(--md-sys-color-primary)]">
            <Trophy className="h-3.5 w-3.5" />
            CHUỖI ÔN THI & HUY HIỆU CLAWD
          </div>
          <h2 className="mt-0.5 text-base sm:text-lg font-extrabold text-[var(--md-sys-color-on-surface)]">
            Chuỗi {profile.currentStreak} ngày • Đã mở {profile.unlockedCount}/{profile.totalBadges}{' '}
            huy hiệu
          </h2>
        </div>

        <button
          type="button"
          disabled={exporting}
          onClick={handleExport}
          data-testid="export-achievement-card-btn"
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--md-sys-color-primary)] px-3.5 py-2 text-xs font-bold text-[var(--md-sys-color-on-primary)] transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
        >
          <ImageDown className="h-3.5 w-3.5" />
          {exporting ? 'Đang xuất ảnh...' : 'Tải thẻ thành tích PNG'}
        </button>
      </div>

      {/* 4 ô chỉ số + thanh hoạt động 7 ngày */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] p-3">
          <div className="text-[11px] font-bold text-[var(--md-sys-color-on-surface-variant)]">
            Chuỗi hiện tại
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-xl font-black text-amber-600 tabular-nums">
              {profile.currentStreak}
            </span>
            <span className="text-xs font-bold text-[var(--md-sys-color-on-surface-variant)]">
              ngày (kỷ lục {profile.longestStreak})
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] p-3">
          <div className="text-[11px] font-bold text-[var(--md-sys-color-on-surface-variant)]">
            Tổng trạm vượt qua
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-xl font-black text-[var(--md-sys-color-primary)] tabular-nums">
              {profile.totalStations}
            </span>
            <span className="text-xs font-bold text-[var(--md-sys-color-on-surface-variant)]">
              trạm
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] p-3">
          <div className="text-[11px] font-bold text-[var(--md-sys-color-on-surface-variant)]">
            Độ chính xác chung
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-xl font-black text-emerald-600 tabular-nums">
              {profile.accuracyPct}%
            </span>
            <span className="text-xs font-bold text-[var(--md-sys-color-on-surface-variant)]">
              ({profile.totalCorrect}/{profile.totalQuestions})
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] p-3">
          <div className="text-[11px] font-bold text-[var(--md-sys-color-on-surface-variant)]">
            7 ngày gần nhất
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-1">
            {profile.last7Days.map((d) => (
              <span
                key={d.dateKey}
                title={`${d.dateKey}: ${d.sessionsCount} lượt`}
                className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-extrabold ${
                  d.sessionsCount > 0
                    ? 'bg-emerald-500 text-white'
                    : d.isToday
                      ? 'border border-dashed border-[var(--md-sys-color-primary)] text-[var(--md-sys-color-primary)]'
                      : 'bg-[var(--md-sys-color-surface-container)] text-[var(--md-sys-color-on-surface-variant)]'
                }`}
              >
                {d.dayLabel}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Lưới 10 huy hiệu Clawd */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
        {profile.badges.map((b) => {
          const style = getRarityStyle(b.rarity, b.unlocked);
          const gifPath = getClawdGifPublicPath(b.gifId);
          const pct = Math.min(100, Math.round((b.progress / Math.max(1, b.target)) * 100));

          return (
            <div
              key={b.id}
              data-testid={`clawd-badge-${b.id}`}
              data-unlocked={b.unlocked ? 'true' : 'false'}
              className={`flex flex-col justify-between rounded-2xl border p-3 transition ${style.card}`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--md-sys-color-surface)] border border-[var(--md-sys-color-outline-variant)] p-1">
                    {gifPath && (
                      <img
                        src={resolvePublicAssetUrl(gifPath)}
                        alt={b.title}
                        loading="lazy"
                        className={`clawd-pixel h-10 w-10 object-contain ${
                          b.unlocked ? '' : 'grayscale opacity-45'
                        }`}
                      />
                    )}
                    {!b.unlocked && (
                      <span className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-slate-700 text-white">
                        <Lock className="h-2.5 w-2.5" />
                      </span>
                    )}
                  </div>

                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${style.chip}`}
                  >
                    {style.label}
                  </span>
                </div>

                <h3 className="mt-2.5 text-xs font-black text-[var(--md-sys-color-on-surface)]">
                  {b.title}
                </h3>
                <p className="mt-0.5 text-[11px] leading-snug text-[var(--md-sys-color-on-surface-variant)]">
                  {b.description}
                </p>
              </div>

              <div className="mt-2.5 space-y-1">
                <div className="flex items-center justify-between text-[10px] font-bold text-[var(--md-sys-color-on-surface-variant)] tabular-nums">
                  <span>Tiến độ</span>
                  <span>
                    {b.progress}/{b.target}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/10">
                  <div
                    className={`h-full rounded-full transition-all ${
                      b.unlocked ? 'bg-emerald-500' : 'bg-[var(--md-sys-color-primary)]/60'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
