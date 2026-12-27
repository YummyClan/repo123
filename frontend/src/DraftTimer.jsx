import React, { useState, useEffect } from 'react';

export default function DraftTimer({ draftExpiresAt, onTimeout }) {
  const [timeLeft, setTimeLeft] = useState(0);

  useEffect(() => {
    if (!draftExpiresAt) return;

    const updateTimer = () => {
      const remaining = Math.max(0, Math.floor((draftExpiresAt - Date.now()) / 1000));
      setTimeLeft(remaining);

      if (remaining === 0 && onTimeout) {
        onTimeout();
      }
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);

    return () => clearInterval(interval);
  }, [draftExpiresAt, onTimeout]);

  return (
    <div className="text-amber-400 font-mono text-lg mb-4">
      Time Remaining: <span className="font-bold">{timeLeft}s</span>
    </div>
  );
}
