import { useEffect, useRef } from 'react';

type AnimationCallback = (elapsedTime: number) => void;

export function useAnimationFrame(callback: AnimationCallback) {
  const callbackRef = useRef(callback);

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    let frameId = 0;

    function tick(elapsedTime: number) {
      callbackRef.current(elapsedTime);
      frameId = requestAnimationFrame(tick);
    }

    frameId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frameId);
    };
  }, []);
}
