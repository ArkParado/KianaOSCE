import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { RefreshCw, WifiOff } from 'lucide-react';
import type { ActiveExamConfig } from '../types';
import { useOnlineRoom } from './useOnlineRoom';
import { OnlineHubPage, type OnlineHubSubTab } from './OnlineHubPage';
import { OnlineLobbyPage } from './OnlineLobbyPage';
import { OnlineExamPage } from './OnlineExamPage';
import { OnlineRevealPage } from './OnlineRevealPage';

interface OnlineArenaPageProps {
  initialRoomCode?: string;
  initialSubTab?: OnlineHubSubTab;
  snowEnabled: boolean;
  onToggleSnow: () => void;
  onActiveFullscreenChange: (isFullscreen: boolean) => void;
  onRoomConnectedChange?: (inRoom: boolean) => void;
  onGoToOfflineExam?: () => void;
  onStartTrapExam?: (config: ActiveExamConfig) => void;
}

export const OnlineArenaPage: React.FC<OnlineArenaPageProps> = ({
  initialRoomCode = '',
  initialSubTab = 'rooms',
  snowEnabled,
  onToggleSnow,
  onActiveFullscreenChange,
  onRoomConnectedChange,
  onGoToOfflineExam,
  onStartTrapExam,
}) => {
  const room = useOnlineRoom(initialRoomCode);
  const phase = room.snapshot?.phase ?? null;
  const inRoom = Boolean(room.snapshot);

  const isFullscreenPhase =
    phase === 'countdown' || phase === 'running' || phase === 'reveal_countdown';

  useEffect(() => {
    onActiveFullscreenChange(isFullscreenPhase);
    return () => {
      onActiveFullscreenChange(false);
    };
  }, [isFullscreenPhase, onActiveFullscreenChange]);

  useEffect(() => {
    onRoomConnectedChange?.(inRoom);
    return () => {
      onRoomConnectedChange?.(false);
    };
  }, [inRoom, onRoomConnectedChange]);

  const connectionBannerNode =
    room.status === 'reconnecting' ? (
      <div
        role="status"
        data-testid="online-reconnecting-banner"
        className="fixed top-3 left-1/2 z-[60] -translate-x-1/2 rounded-full bg-amber-600 px-4 py-2 text-xs font-extrabold text-white shadow-xl flex items-center gap-2.5 max-w-[calc(100vw-1.5rem)]"
      >
        <WifiOff className="h-3.5 w-3.5 shrink-0 animate-pulse" />
        <span className="truncate">Đang tự động kết nối lại phòng thi...</span>
        <button
          type="button"
          onClick={room.reconnectNow}
          data-testid="online-reconnecting-retry-btn"
          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-black text-amber-800 transition hover:bg-amber-50 cursor-pointer"
        >
          <RefreshCw className="h-3 w-3" />
          Kết nối lại ngay
        </button>
      </div>
    ) : room.status === 'error' && room.snapshot ? (
      <div
        role="alert"
        data-testid="online-disconnected-banner"
        className="fixed top-3 left-1/2 z-[60] -translate-x-1/2 rounded-full bg-rose-700 px-4 py-2 text-xs font-extrabold text-white shadow-xl flex items-center gap-2.5 max-w-[calc(100vw-1.5rem)]"
      >
        <WifiOff className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">Mất kết nối phòng thi!</span>
        <button
          type="button"
          onClick={room.reconnectNow}
          data-testid="online-reconnect-now-btn"
          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-black text-rose-700 transition hover:bg-rose-50 cursor-pointer"
        >
          <RefreshCw className="h-3 w-3" />
          Kết nối lại ngay
        </button>
      </div>
    ) : null;

  // Render banner qua Portal ra document.body để luôn nổi trên <header z-30> ở mọi pha (Lobby/Results/Running)
  const connectionBanner =
    connectionBannerNode && typeof document !== 'undefined'
      ? createPortal(connectionBannerNode, document.body)
      : connectionBannerNode;

  if (!room.snapshot) {
    return (
      <>
        {connectionBanner}
        <OnlineHubPage
          initialRoomCode={initialRoomCode}
          initialSubTab={initialSubTab}
          serverUrl={room.serverUrl}
          onChangeServerUrl={room.setServerUrl}
          status={room.status}
          error={room.error}
          lastJoinBlockedRoomCode={room.lastJoinBlockedRoomCode}
          onClearError={room.clearError}
          onCreateRoom={room.createRoom}
          onJoinRoom={room.joinRoom}
          onJoinAsSpectator={room.joinRoomAsSpectator}
          onStartTrapExam={onStartTrapExam}
        />
      </>
    );
  }

  if (room.snapshot.phase === 'lobby') {
    return (
      <>
        {connectionBanner}
        <OnlineLobbyPage
          snapshot={room.snapshot}
          serverUrl={room.serverUrl}
          lastRoundArchive={room.lastRoundArchive}
          error={room.error}
          onUpdateSettings={room.updateSettings}
          onReorderPlayer={room.reorderPlayer}
          onShufflePlayers={room.shufflePlayers}
          onKickPlayer={room.kickPlayer}
          onUploadCustomDeck={room.uploadCustomDeck}
          onStartExam={room.startExam}
          onLeaveRoom={room.leaveRoom}
        />
      </>
    );
  }

  if (room.snapshot.phase === 'countdown' || room.snapshot.phase === 'running') {
    return (
      <>
        {connectionBanner}
        <OnlineExamPage
          snapshot={room.snapshot}
          serverUrl={room.serverUrl}
          clockOffsetMs={room.clockOffsetMs}
          snowEnabled={snowEnabled}
          onToggleSnow={onToggleSnow}
          waitChatMessages={room.waitChatMessages}
          waitChatError={room.waitChatError}
          onSubmitAnswer={room.submitAnswer}
          onSendWaitChat={room.sendWaitChat}
          onAbortExam={room.abortExam}
          onLeaveRoom={room.leaveRoom}
        />
      </>
    );
  }

  return (
    <>
      {connectionBanner}
      <OnlineRevealPage
        snapshot={room.snapshot}
        serverUrl={room.serverUrl}
        sessionToken={room.sessionToken}
        clockOffsetMs={room.clockOffsetMs}
        onSkipReveal={room.skipReveal}
        onResetLobby={room.resetLobby}
        onLeaveRoom={room.leaveRoom}
        onGoToOfflineExam={onGoToOfflineExam}
      />
    </>
  );
};
