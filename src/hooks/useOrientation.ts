import { useEffect, useState } from 'react';
import type { AppOrientation } from '../types';

export function useOrientation(): AppOrientation {
  const getOrientation = (): AppOrientation => {
    if (typeof window === 'undefined') return 'portrait';
    return window.innerWidth > window.innerHeight ? 'landscape' : 'portrait';
  };

  const [orientation, setOrientation] = useState<AppOrientation>(getOrientation);

  useEffect(() => {
    const onResize = () => setOrientation(getOrientation());
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  return orientation;
}
