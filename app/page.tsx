"use client";
import { useState } from 'react';
import dynamic from 'next/dynamic';

const FlashJuiceApp = dynamic(() => import('./flash-juice-app'), { ssr: false });

export default function Page() {
  const [entered, setEntered] = useState(false);

  if (!entered) {
    return (
      <main style={{
        minHeight: '100dvh', color: '#fff',
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        gap: '24px'
      }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-sm.webp" alt="Flash Juice" width={72} height={72} decoding="async" style={{ width: 72, height: 72, objectFit: 'contain' }} />
        <h1 className="text-[10px] font-bold tracking-[0.5em] uppercase text-white/60">
          Flash Juice
        </h1>
        <button
          onClick={() => setEntered(true)}
          style={{
            marginTop: '8px',
            padding: '14px 48px',
            background: 'transparent',
            border: '1px solid rgba(255,136,0,0.3)',
            color: '#FF8800',
            borderRadius: '16px',
            fontSize: '10px',
            letterSpacing: '0.2em',
            textTransform: 'uppercase',
            cursor: 'pointer',
          }}
        >
          Enter
        </button>
      </main>
    );
  }

  return <FlashJuiceApp />;
}
