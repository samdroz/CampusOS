import React, { useEffect } from 'react';

interface PageTransitionProps {
  pageKey: string;
  children: React.ReactNode;
}

export const PageTransition: React.FC<PageTransitionProps> = ({ pageKey, children }) => {
  useEffect(() => {
    const mainEl = document.querySelector('main');
    if (mainEl && mainEl.scrollTop > 0) {
      mainEl.scrollTop = 0;
    }
  }, [pageKey]);

  return (
    <div key={pageKey} className="w-full min-h-full campus-page-enter">
      {children}
    </div>
  );
};
