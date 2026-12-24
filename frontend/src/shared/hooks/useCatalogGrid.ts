import { useEffect, useState } from 'react';

export type CatalogGrid = {
  columns: number;
  rows: number;
};

export function calculateCatalogGrid(width: number, height: number): CatalogGrid {
  const columns = width >= 1180 ? 4 : width >= 720 ? 3 : 2;
  const rows = width < 720
    ? (height >= 780 ? 3 : 2)
    : (height >= 840 ? 3 : 2);
  return { columns, rows };
}

export function useCatalogGrid(): CatalogGrid {
  const [grid, setGrid] = useState<CatalogGrid>(() => (
    typeof window === 'undefined'
      ? { columns: 2, rows: 2 }
      : calculateCatalogGrid(window.innerWidth, window.innerHeight)
  ));

  useEffect(() => {
    let frame = 0;
    const update = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        setGrid(calculateCatalogGrid(window.innerWidth, window.innerHeight));
      });
    };
    window.addEventListener('resize', update);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', update);
    };
  }, []);

  return grid;
}
