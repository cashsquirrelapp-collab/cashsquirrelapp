import React from 'react';

/** Whether a media query matches now, kept up to date (the feature showcase and the chat stage draw phones their own way). */
export function useMedia(query: string) {
  const [match, setMatch] = React.useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches);
  React.useEffect(() => {
    const list = window.matchMedia(query);
    const change = () => setMatch(list.matches);
    change();
    list.addEventListener('change', change);
    return () => list.removeEventListener('change', change);
  }, [query]);
  return match;
}
