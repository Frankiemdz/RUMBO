/**
 * Contadores de uso que no se pueden deducir de los datos guardados
 * (cuántas veces se ha arrastrado un bloque, pospuesto una tarea, bloques de concentración…).
 * Se guardan en la colección 'meta' con id 'counters' y alimentan algunos logros.
 */
import { store } from '../core/store.js';

export const counters = () => store.get('meta', 'counters') || { id: 'counters' };

export async function bump(name, amount = 1) {
  const c = counters();
  await store.put('meta', { ...c, [name]: (Number(c[name]) || 0) + amount });
}
