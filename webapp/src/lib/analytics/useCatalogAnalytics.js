import { useEffect, useRef } from 'react';
import { analytics } from './index.js';

export function useCatalogAnalytics({ ready, categories, lines, brands, searches, resultCount, products }) {
  const previousSearch = useRef('');
  const previousFilters = useRef('');
  const previousList = useRef('');
  const fieldCount = searches.filter((value) => value.trim()).length;
  const searchSignature = fieldCount ? JSON.stringify(searches) : '';
  const categoryCount = categories.length;
  const lineCount = lines.length;
  const brandCount = brands.length;
  const filterSignature = categoryCount || lineCount || brandCount
    ? JSON.stringify([categories, lines, brands]) : '';
  const ids = [...new Set(products.map((product) => String(product.id)))];
  const visibleCount = ids.length;
  const listSignature = visibleCount ? JSON.stringify(ids) : '';
  const previewSignature = JSON.stringify(products.slice(0, 20).map((product) => String(product.codigo)));

  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => {
      if (searchSignature !== previousSearch.current && searchSignature) {
        analytics.track('search', { field_count: fieldCount, result_count: resultCount });
      }
      if (filterSignature !== previousFilters.current) {
        analytics.track('catalog_filter_applied', {
          category_count: categoryCount, line_count: lineCount, brand_count: brandCount,
          result_count: resultCount,
        });
      }
      if (listSignature && listSignature !== previousList.current) {
        analytics.track('view_item_list', {
          result_count: resultCount, visible_count: visibleCount, items: JSON.parse(previewSignature),
        });
      }
      previousSearch.current = searchSignature;
      previousFilters.current = filterSignature;
      previousList.current = listSignature;
    }, 400);
    return () => clearTimeout(timer);
  }, [ready, fieldCount, searchSignature, filterSignature, listSignature, visibleCount,
    previewSignature, resultCount, categoryCount, lineCount, brandCount]);
}
