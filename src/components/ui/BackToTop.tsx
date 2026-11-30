import { useState, useEffect } from 'react';
import { ArrowUp } from 'lucide-react';

export function BackToTop() {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const toggleVisibility = () => {
      if (window.scrollY > 300) {
        setIsVisible(true);
      } else {
        setIsVisible(false);
      }
    };

    window.addEventListener('scroll', toggleVisibility);
    return () => window.removeEventListener('scroll', toggleVisibility);
  }, []);

  const scrollToTop = () => {
    window.scrollTo({
      top: 0,
      behavior: 'smooth'
    });
  };

  if (!isVisible) return null;

  return (
    <button
      onClick={scrollToTop}
      // Sur téléphone, au-dessus de la barre de navigation du bas (pour ne pas cacher « Plus ») ; sur ordinateur, en bas à droite
      className="fixed right-4 bottom-[calc(84px+env(safe-area-inset-bottom))] lg:bottom-6 lg:right-6 p-2.5 lg:p-3 bg-[#0E4D3F] hover:bg-[#0E4D3F]/90 text-white rounded-full shadow-lg transition-all duration-300 z-30"
      aria-label="Retour en haut"
    >
      <ArrowUp className="w-5 h-5" />
    </button>
  );
}