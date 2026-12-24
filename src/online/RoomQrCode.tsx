import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface RoomQrCodeProps {
  url: string;
  roomCode: string;
  size?: number;
  caption?: string;
}

export const RoomQrCode: React.FC<RoomQrCodeProps> = ({
  url,
  roomCode,
  size = 180,
  caption = 'Quét bằng camera điện thoại để vào thẳng phòng',
}) => {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setError(null);
    QRCode.toDataURL(url, {
      width: size * 2,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((out) => {
        if (active) setDataUrl(out);
      })
      .catch(() => {
        if (active) setError('Không thể tạo mã QR lúc này.');
      });
    return () => {
      active = false;
    };
  }, [url, size]);

  return (
    <div
      data-testid="room-qr-card"
      className="keep-light-surface inline-flex flex-col items-center rounded-2xl border border-slate-200 bg-white p-3 text-center shadow-md"
    >
      {error ? (
        <div className="flex h-36 w-36 items-center justify-center text-xs font-semibold text-rose-700">
          {error}
        </div>
      ) : dataUrl ? (
        <img
          src={dataUrl}
          alt={`Mã QR vào phòng ${roomCode}`}
          width={size}
          height={size}
          className="block rounded-lg select-none"
        />
      ) : (
        <div
          style={{ width: size, height: size }}
          className="flex items-center justify-center rounded-lg bg-slate-100 text-xs font-semibold text-slate-500"
        >
          Đang tạo QR...
        </div>
      )}
      <div className="mt-2 text-xs font-black tracking-[0.22em] text-slate-900">
        {roomCode}
      </div>
      {caption && (
        <p className="mt-0.5 max-w-[200px] text-[11px] font-medium leading-snug text-slate-600">
          {caption}
        </p>
      )}
    </div>
  );
};
