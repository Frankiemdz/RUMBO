/** Categorías personalizables. */
import { store } from '../core/store.js';
import { uid } from '../core/utils.js';
import { validateCategory, assertValid } from '../core/validate.js';

export const PALETTE = ['#4C8DFF', '#B07CFF', '#2ECC8F', '#F5A524', '#E8C25A', '#FF7A59', '#2EC4C4', '#FF5C8A', '#8A94A6'];

export const categories = () => store.all('categories').sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

export const categoryById = (id) => (id ? store.get('categories', id) : null);

export const categoryColor = (id) => categoryById(id)?.color || '#8A94A6';

export function saveCategory(c) {
  const clean = { id: c.id || uid('cat'), order: c.order ?? store.data.categories.size, ...c, name: (c.name || '').trim() };
  assertValid(validateCategory(clean));
  return store.put('categories', clean);
}

export async function deleteCategory(id) {
  for (const t of store.all('tasks').filter((x) => x.categoryId === id)) await store.put('tasks', { ...t, categoryId: null }, { silent: true });
  for (const g of store.all('goals').filter((x) => x.categoryId === id)) await store.put('goals', { ...g, categoryId: null }, { silent: true });
  await store.remove('categories', id);
}
